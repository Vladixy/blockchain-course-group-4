import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppConfig } from "../../../src/config/env.ts";
import { ConfigError } from "../../../src/config/env.ts";
import type { DeploymentManifest } from "../../../src/config/manifest.ts";
import { readManifest } from "../../../src/config/manifest.ts";
import { assertInsideLocal, deploymentFilesDir, localPaths } from "../../../src/config/paths.ts";
import { createPool } from "../../../src/db/client.ts";
import { buildContext } from "../../../src/runtime.ts";
import { runBootstrap, runReset } from "../../../src/scripts/lib/bootstrap.ts";
import { nodeIsRunning, nodeProvider, stopNode } from "../../../src/scripts/lib/hardhat-node.ts";
import { readJournal, writeJournal } from "../../../src/scripts/lib/local-state.ts";
import { isPortOpen, startPostgres, stopPostgres } from "../../../src/scripts/lib/postgres.ts";
import { generateMasterKey } from "../../../src/storage/encryption/master-key.ts";
import { testConfig } from "../../helpers/environment.ts";

/**
 * A second, throwaway deployment under its own data root and ports, so the bootstrap pipeline
 * can be run, interrupted, and reset without touching the shared test deployment.
 */
const config: AppConfig = testConfig({
  LOCAL_DIR: ".local/test-boot",
  PORT: "3300",
  NODE_RPC_PORT: "8845",
  DB_PORT: "54629",
});
const BOOT_TIMEOUT = 240_000;

function cleanUp(): Promise<void> {
  return (async () => {
    await stopNode(config).catch(() => false);
    stopPostgres(config);
    if (existsSync(config.localDir)) {
      rmSync(assertInsideLocal(config, config.localDir), {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 300,
      });
    }
  })();
}

async function deploymentRows(): Promise<{ id: string; active: boolean }[]> {
  const postgres = await startPostgres(config);
  const pool = createPool(postgres.connection);
  try {
    const result = await pool.query(
      "SELECT deployment_id, active FROM deployments ORDER BY created_at",
    );
    return result.rows.map((row) => ({
      id: String(row["deployment_id"]),
      active: Boolean(row["active"]),
    }));
  } finally {
    await pool.end();
    await postgres.stop();
  }
}

/** Build and close an application context, as the server does at startup. */
async function startContext(manifest: DeploymentManifest): Promise<void> {
  const postgres = await startPostgres(config);
  try {
    const ctx = await buildContext(config, manifest, postgres.connection);
    ctx.chain.provider.destroy();
    await ctx.db.end();
  } finally {
    await postgres.stop();
  }
}

describe("the bootstrap pipeline", () => {
  let first: DeploymentManifest;

  beforeAll(async () => {
    expect(config.localDir).toMatch(/[\\/]\.local[\\/]test-boot$/);
    await cleanUp();
    first = await runBootstrap(config, { seed: false });
  }, BOOT_TIMEOUT);

  afterAll(async () => {
    await cleanUp();
    expect(await isPortOpen(config.nodePort)).toBe(false);
    expect(await isPortOpen(config.dbPort)).toBe(false);
  }, BOOT_TIMEOUT);

  it("publishes a manifest and a completed journal for one deployment", async () => {
    expect(readManifest(config)).toEqual(first);
    const journal = readJournal(config);
    expect(journal?.deploymentId).toBe(first.deploymentId);
    expect(journal?.completedAt).not.toBeNull();
    expect(journal?.steps.published).toBe(true);
    expect(await nodeIsRunning(config)).toBe(true);
    // The journal records fingerprints only, never the key itself.
    const key = readFileSync(localPaths(config).masterKey, "utf8").trim();
    expect(readFileSync(localPaths(config).journal, "utf8")).not.toContain(key);
    expect(await deploymentRows()).toEqual([{ id: first.deploymentId, active: true }]);
  });

  it("refuses to initialise over a completed deployment", async () => {
    await expect(runBootstrap(config, { seed: false })).rejects.toThrow(/already exists/);
    expect(readManifest(config)).toEqual(first);
  });

  it(
    "refuses to start without the master key, or with a different one",
    async () => {
      const keyPath = localPaths(config).masterKey;
      const backup = `${keyPath}.test-backup`;
      renameSync(keyPath, backup);
      try {
        await expect(startContext(first)).rejects.toThrow(ConfigError);
        await expect(startContext(first)).rejects.toThrow(/master encryption key is missing/);
        generateMasterKey(keyPath);
        await expect(startContext(first)).rejects.toThrow(/does not match this deployment's data/);
      } finally {
        rmSync(keyPath, { force: true });
        renameSync(backup, keyPath);
      }
      await expect(startContext(first)).resolves.toBeUndefined();
    },
    BOOT_TIMEOUT,
  );

  it(
    "resumes an interrupted initialisation with the same deployment and contract",
    async () => {
      // Simulate a crash after the contract was deployed but before the manifest was published.
      const journal = readJournal(config);
      if (journal === null) throw new Error("No journal");
      delete journal.steps.published;
      writeJournal(config, { ...journal, completedAt: null });
      rmSync(localPaths(config).manifest);
      const provider = nodeProvider(config);
      const deployer = (await provider.listAccounts())[0];
      const nonceBefore =
        deployer === undefined ? -1 : await provider.getTransactionCount(deployer.address);

      const resumed = await runBootstrap(config, { seed: false });
      expect(resumed.deploymentId).toBe(first.deploymentId);
      expect(resumed.contractAddress).toBe(first.contractAddress);
      expect(readJournal(config)?.completedAt).not.toBeNull();
      // Nothing was deployed or funded a second time.
      expect(
        deployer === undefined ? -1 : await provider.getTransactionCount(deployer.address),
      ).toBe(nonceBefore);
      provider.destroy();
      expect(await deploymentRows()).toEqual([{ id: first.deploymentId, active: true }]);
    },
    BOOT_TIMEOUT,
  );

  it("refuses to reset while the application port is open", async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(config.port, "127.0.0.1", resolve));
    try {
      await expect(runReset(config)).rejects.toThrow(/still running on port/);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    expect(readManifest(config)?.deploymentId).toBe(first.deploymentId);
  });

  it(
    "resets to a new deployment and removes the old one's rows and files",
    async () => {
      const oldFiles = deploymentFilesDir(config, first.deploymentId);
      // A stored file of the old deployment, which the reset must remove with its rows.
      mkdirSync(oldFiles, { recursive: true });
      writeFileSync(join(oldFiles, "stored.bin"), "old deployment data");

      const second = await runReset(config);
      expect(second.deploymentId).not.toBe(first.deploymentId);
      expect(readManifest(config)?.deploymentId).toBe(second.deploymentId);
      expect(readJournal(config)?.deploymentId).toBe(second.deploymentId);
      expect(existsSync(oldFiles)).toBe(false);
      expect(await deploymentRows()).toEqual([{ id: second.deploymentId, active: true }]);
      // The kept master key opens the new deployment.
      await expect(startContext(second)).resolves.toBeUndefined();
    },
    BOOT_TIMEOUT,
  );
});
