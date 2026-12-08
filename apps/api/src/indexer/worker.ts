import { Interface } from "ethers";
import type { Log, Result } from "ethers";
import { MARKETPLACE_ABI } from "@group4/shared/abi/marketplace-abi";
import type { AppContext } from "../context.ts";
import { withTransaction } from "../db/client.ts";
import { setHalted } from "../db/deployments.repository.ts";
import { moveCursor, readCursor } from "./cursor.ts";
import type { Cursor } from "./cursor.ts";
import { EVENT_HANDLERS, resourceKeyOf } from "./handlers/index.ts";
import type { IndexedEvent } from "./indexed-event.ts";
import { insertEvent } from "./projections.repository.ts";
import { detectReset } from "./reset-detection.ts";

const POLL_MS = 500;
const MAX_BLOCKS_PER_BATCH = 500;
const FULL_CHECK_EVERY = 20;

const abi = new Interface(MARKETPLACE_ABI);

function plain(value: unknown): string | boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "bigint" || typeof value === "number") return value.toString();
  // db compares hex lowercase
  return String(value).toLowerCase();
}

function decode(log: Log, blockTime: number): IndexedEvent | null {
  const parsed = abi.parseLog({ topics: [...log.topics], data: log.data });
  if (parsed === null) return null;
  const values: Result = parsed.args;
  const args: Record<string, string | boolean> = {};
  parsed.fragment.inputs.forEach((input, index) => {
    args[input.name] = plain(values[index]);
  });
  return {
    name: parsed.name,
    args,
    txHash: log.transactionHash.toLowerCase(),
    logIndex: log.index,
    blockNumber: log.blockNumber,
    blockHash: log.blockHash.toLowerCase(),
    blockTime,
  };
}

// one tx per range, crash-safe
export class IndexerWorker {
  private readonly ctx: AppContext;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;
  private ticks = 0;
  private cursor: Cursor | null = null;

  constructor(ctx: AppContext) {
    this.ctx = ctx;
  }

  async start(): Promise<void> {
    const { cursor, haltedReason } = await readCursor(this.ctx);
    this.cursor = cursor;
    this.ctx.sync.setIndexed(cursor.number, cursor.timestamp);
    if (haltedReason !== null) this.ctx.sync.halt(haltedReason);
    await this.tick();
    this.schedule();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer !== null) clearTimeout(this.timer);
    while (this.running) await new Promise((resolve) => setTimeout(resolve, 20));
  }

  // for tests and seed
  async catchUp(): Promise<void> {
    const head = await this.ctx.chain.head();
    while (!this.ctx.sync.halted && (this.cursor?.number ?? 0) < head.number) {
      if (this.running) await new Promise((resolve) => setTimeout(resolve, 10));
      else await this.tick(true);
    }
  }

  private schedule(): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      void this.tick().finally(() => {
        this.schedule();
      });
    }, POLL_MS);
  }

  private async tick(rethrow = false): Promise<void> {
    if (this.running || this.stopped || this.cursor === null) return;
    this.running = true;
    try {
      await this.step(this.cursor);
    } catch (error) {
      // nothing committed, retried next tick
      this.ctx.sync.setHead(null);
      if (rethrow) throw error;
      if (!this.stopped)
        console.error(`[indexer] ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }

  private async step(cursor: Cursor): Promise<void> {
    const { ctx } = this;
    if (ctx.sync.halted) return;
    const head = await ctx.chain.head();

    const problem = await detectReset(ctx, cursor, head, this.ticks % FULL_CHECK_EVERY === 0);
    this.ticks += 1;
    if (problem !== null) {
      ctx.sync.halt(problem);
      await setHalted(ctx.db, ctx.manifest.deploymentId, problem);
      console.error(`[indexer] halted: ${problem}`);
      return;
    }
    ctx.sync.setHead(head.number);
    if (head.number === cursor.number) return;

    const from = cursor.number + 1;
    const to = Math.min(head.number, cursor.number + MAX_BLOCKS_PER_BATCH);
    const target = to === head.number ? head : await ctx.chain.blockAt(to);
    if (target === null) throw new Error(`Block ${to} is not available`);
    const logs = await ctx.chain.provider.getLogs({
      address: ctx.manifest.contractAddress,
      fromBlock: from,
      toBlock: to,
    });

    const blockTimes = new Map<number, number>([[target.number, target.timestamp]]);
    for (const log of logs) {
      if (blockTimes.has(log.blockNumber)) continue;
      const block = await ctx.chain.blockAt(log.blockNumber);
      if (block === null) throw new Error(`Block ${log.blockNumber} is not available`);
      blockTimes.set(log.blockNumber, block.timestamp);
    }
    const events = logs
      .map((log) => decode(log, blockTimes.get(log.blockNumber) ?? 0))
      .filter((event): event is IndexedEvent => event !== null)
      .sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);

    const next: Cursor = { number: target.number, hash: target.hash, timestamp: target.timestamp };
    await withTransaction(ctx.db, async (tx) => {
      for (const event of events) {
        const fresh = await insertEvent(tx, ctx.manifest.deploymentId, event, resourceKeyOf(event));
        const handle = EVENT_HANDLERS[event.name];
        if (fresh && handle !== undefined) await handle(ctx, tx, event);
      }
      await moveCursor(ctx, tx, next);
    });
    this.cursor = next;
    ctx.sync.setIndexed(next.number, next.timestamp);
  }
}
