import { existsSync, rmSync } from "node:fs";
import { assertInsideLocal } from "../../src/config/paths.ts";
import { runBootstrap } from "../../src/scripts/lib/bootstrap.ts";
import { stopNode } from "../../src/scripts/lib/hardhat-node.ts";
import { startPostgres, stopPostgres } from "../../src/scripts/lib/postgres.ts";
import { testConfig } from "./environment.ts";

/**
 * Create a fresh, isolated deployment for the whole test run: its own PostgreSQL data, its own
 * Hardhat node, its own file storage. Everything is under .local/test-api and removed first.
 */
export default async function setup(): Promise<() => Promise<void>> {
  const config = testConfig();
  if (existsSync(config.localDir)) {
    await stopNode(config).catch(() => false);
    stopPostgres(config);
    rmSync(assertInsideLocal(config, config.localDir), {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 300,
    });
  }
  await runBootstrap(config, { seed: true });
  const postgres = await startPostgres(config);
  return async () => {
    await postgres.stop();
    stopPostgres(config);
    await stopNode(config).catch(() => false);
  };
}
