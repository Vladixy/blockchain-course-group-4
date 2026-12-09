import type { Server } from "node:http";
import { loadConfig } from "../../src/config/env.ts";
import type { AppConfig, EnvSource } from "../../src/config/env.ts";
import { requireManifest } from "../../src/config/manifest.ts";
import type { AppContext } from "../../src/context.ts";
import { createPool } from "../../src/db/client.ts";
import type { DbPool } from "../../src/db/client.ts";
import { IndexerWorker } from "../../src/indexer/worker.ts";
import { buildContext } from "../../src/runtime.ts";
import { readDbConfig } from "../../src/scripts/lib/local-state.ts";
import { createApp } from "../../src/server.ts";

/**
 * The integration tests run against their own database, node, and file storage under
 * .local/test-api, on their own ports, so they can run beside a live demo and never touch it.
 */
export const TEST_ENV: EnvSource = {
  LOCAL_DIR: ".local/test-api",
  PORT: "3100",
  NODE_RPC_PORT: "8645",
  DB_PORT: "54429",
  MALWARE_SCANNER: "none",
};

export function testConfig(overrides: EnvSource = {}): AppConfig {
  return loadConfig({ ...TEST_ENV, ...overrides }, process.platform);
}

export interface TestApp {
  ctx: AppContext;
  config: AppConfig;
  /** Base URL of this test file's own HTTP listener. */
  baseUrl: string;
  /** The Origin a browser would send: the configured public origin. */
  origin: string;
  indexer: IndexerWorker;
  /** Index everything mined so far, so projections reflect the chain. */
  sync: () => Promise<void>;
  /** Move chain time forward and mine a block. */
  advanceTime: (seconds: number) => Promise<void>;
  chainTime: () => Promise<number>;
  stop: () => Promise<void>;
}

/** Start the application in-process on an ephemeral port against the shared test deployment. */
export async function startTestApp(overrides: EnvSource = {}): Promise<TestApp> {
  const config = testConfig(overrides);
  const manifest = requireManifest(config);
  const connection = readDbConfig(config);
  if (connection === null)
    throw new Error("The test database is not initialised; global setup did not run");
  const ctx = await buildContext(config, manifest, connection);
  const indexer = new IndexerWorker(ctx);
  await indexer.start();
  const server: Server = await new Promise((resolve) => {
    const listener = createApp(ctx).listen(0, "127.0.0.1", () => {
      resolve(listener);
    });
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("No listener address");
  const provider = ctx.chain.provider;
  return {
    ctx,
    config,
    baseUrl: `http://127.0.0.1:${address.port}`,
    origin: config.publicOrigin,
    indexer,
    sync: () => indexer.catchUp(),
    advanceTime: async (seconds) => {
      await provider.send("evm_increaseTime", [`0x${seconds.toString(16)}`]);
      await provider.send("evm_mine", []);
      await indexer.catchUp();
    },
    chainTime: async () => (await ctx.chain.head()).timestamp,
    stop: async () => {
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      });
      await indexer.stop();
      provider.destroy();
      await ctx.db.end();
    },
  };
}

/**
 * A plain connection to the test database with no indexer and no listener, for changing stored
 * state (such as the indexer cursor) while no application instance is running.
 */
export async function withTestDb<T>(
  work: (db: DbPool, deploymentId: string) => Promise<T>,
): Promise<T> {
  const config = testConfig();
  const connection = readDbConfig(config);
  if (connection === null)
    throw new Error("The test database is not initialised; global setup did not run");
  const db = createPool(connection);
  try {
    return await work(db, requireManifest(config).deploymentId);
  } finally {
    await db.end();
  }
}
