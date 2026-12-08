import { INDEXER_MAX_LAG_BLOCKS } from "@group4/shared";
import type { SyncStatusDto } from "@group4/shared";
import { errors } from "../http/errors.ts";

// indexer writes, API reads to fail closed
export class SyncMonitor {
  private indexed = { number: 0, timestamp: 0 };
  private head: number | null = null;
  private reachable = false;
  private haltReason: string | null = null;

  setIndexed(number: number, timestamp: number): void {
    this.indexed = { number, timestamp };
  }

  setHead(head: number | null): void {
    this.head = head;
    this.reachable = head !== null;
  }

  halt(reason: string): void {
    this.haltReason = reason;
  }

  get indexedBlock(): number {
    return this.indexed.number;
  }

  // time projections are valid for
  get chainTime(): number {
    return this.indexed.timestamp;
  }

  get halted(): boolean {
    return this.haltReason !== null;
  }

  status(): SyncStatusDto {
    return {
      indexedBlock: this.indexed.number,
      headBlock: this.head,
      lagBlocks: this.head === null ? null : Math.max(this.head - this.indexed.number, 0),
      nodeReachable: this.reachable,
      halted: this.halted,
      haltedReason: this.haltReason,
    };
  }

  // halted needs explicit reset
  assertServing(): void {
    if (this.haltReason !== null) {
      throw errors.unavailable(
        `This deployment is no longer served: ${this.haltReason}. The operator must run the reset workflow.`,
        "SYNC_UNAVAILABLE",
      );
    }
  }

  // for ops needing current projections
  assertSynced(): void {
    this.assertServing();
    if (!this.reachable || this.head === null) {
      throw errors.unavailable("The blockchain node cannot be reached right now");
    }
    if (this.head - this.indexed.number > INDEXER_MAX_LAG_BLOCKS) {
      throw errors.unavailable(
        "The indexer is still catching up with the chain; try again shortly",
        "SYNC_UNAVAILABLE",
      );
    }
  }
}
