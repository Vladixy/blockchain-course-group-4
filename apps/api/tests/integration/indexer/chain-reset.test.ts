import { JsonRpcProvider } from "ethers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import type { ConfigDto, HealthDto } from "@group4/shared";
import { expectError } from "../../helpers/assertions.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp, testConfig, withTestDb } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";

const BOGUS_HASH = `0x${"de".repeat(32)}`;

/** The stored cursor, read while no application instance runs. */
function storedCursor() {
  return withTestDb(async (db, deploymentId) => {
    const result = await db.query(
      "SELECT cursor_block, cursor_block_hash, halted_reason FROM deployments WHERE deployment_id = $1",
      [deploymentId],
    );
    const row = result.rows[0];
    return {
      block: Number(row?.["cursor_block"]),
      hash: String(row?.["cursor_block_hash"]),
      halted: (row?.["halted_reason"] ?? null) as string | null,
    };
  });
}

/** Put back the real hash of the cursor block and clear the halt, so later test files run normally. */
async function restoreCursor(): Promise<void> {
  const { block } = await storedCursor();
  const provider = new JsonRpcProvider(testConfig().rpcUrl, undefined, { staticNetwork: true });
  try {
    const real = await provider.getBlock(block);
    if (real?.hash === undefined || real.hash === null)
      throw new Error(`Block ${block} is missing on the node`);
    const hash = real.hash.toLowerCase();
    await withTestDb((db, deploymentId) =>
      db.query(
        "UPDATE deployments SET cursor_block_hash = $2, halted_reason = NULL WHERE deployment_id = $1",
        [deploymentId, hash],
      ),
    );
  } finally {
    provider.destroy();
  }
}

/**
 * The node no longer holds the block the deployment was indexed to (as after a node restart that
 * lost its state). This file simulates it by replacing the stored hash of the cursor block.
 */
describe("a chain reset halts the deployment", () => {
  const running: TestApp[] = [];

  beforeAll(async () => {
    const cursor = await storedCursor();
    expect(cursor.halted).toBeNull();
    await withTestDb((db, deploymentId) =>
      db.query("UPDATE deployments SET cursor_block_hash = $2 WHERE deployment_id = $1", [
        deploymentId,
        BOGUS_HASH,
      ]),
    );
  });

  afterAll(async () => {
    for (const app of running.splice(0)) await app.stop();
    await restoreCursor();
  });

  async function start(): Promise<TestApp> {
    const app = await startTestApp();
    running.push(app);
    return app;
  }

  it("detects the changed block on start, records the halt, and serves only health and config", async () => {
    const app = await start();
    expect(app.ctx.sync.halted).toBe(true);
    const cursor = await storedCursor();
    expect(cursor.halted).toMatch(/differs from the indexed block/);

    const visitor = TestUser.demo(app, "buyer2");
    const config = await visitor.request<ConfigDto>("GET", apiPath("config"));
    expect(config.status).toBe(200);
    expect(config.body.sync.halted).toBe(true);
    expect(config.body.sync.haltedReason).toBe(cursor.halted);
    const health = await visitor.request<HealthDto>("GET", apiPath("health"));
    // Health is a readiness probe: not ready answers 503, still with the health document.
    expect(health.status).toBe(503);
    expect(health.body.live).toBe(true);
    expect(health.body.ready).toBe(false);
    expect(health.body.checks.indexer).toBe(false);
    expect(health.body.checks.database).toBe(true);

    expectError(await visitor.request("GET", apiPath("listings")), 503, "SYNC_UNAVAILABLE");
    expectError(await visitor.request("GET", apiPath("products")), 503, "SYNC_UNAVAILABLE");
    expectError(
      await visitor.request("GET", apiPath("profile", { address: visitor.address })),
      503,
      "SYNC_UNAVAILABLE",
    );
    const challenge = await visitor.request("POST", apiPath("authChallenges"), {
      body: { address: visitor.address, chainId: app.ctx.manifest.chainId },
    });
    expectError(challenge, 503, "SYNC_UNAVAILABLE");
    expect(JSON.stringify(challenge.body)).toMatch(/reset workflow/);

    // The halted indexer neither moves the cursor nor fixes the stored hash.
    await app.sync();
    const after = await storedCursor();
    expect(after.block).toBe(cursor.block);
    expect(after.hash).toBe(BOGUS_HASH);
  });

  it("keeps a second instance halted from the stored reason", async () => {
    const second = await start();
    expect(second.ctx.sync.halted).toBe(true);
    const visitor = TestUser.demo(second, "buyer1");
    expectError(await visitor.request("GET", apiPath("orders")), 503, "SYNC_UNAVAILABLE");
    expect((await visitor.request<ConfigDto>("GET", apiPath("config"))).body.sync.halted).toBe(
      true,
    );
  });

  it("serves again once the operator cleared the halt and the chain matches", async () => {
    for (const app of running.splice(0)) await app.stop();
    await restoreCursor();
    const app = await start();
    expect(app.ctx.sync.halted).toBe(false);
    await app.sync();
    const visitor = TestUser.demo(app, "buyer2");
    expect((await visitor.request("GET", apiPath("listings"))).status).toBe(200);
    expect((await visitor.request<HealthDto>("GET", apiPath("health"))).body.ready).toBe(true);
  });
});
