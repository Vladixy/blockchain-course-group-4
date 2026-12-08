import { randomBytes } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import type { AppConfig } from "../../config/env.ts";
import { packageManagerAgent } from "../../config/env.ts";
import type { DeploymentManifest } from "../../config/manifest.ts";
import { readManifest } from "../../config/manifest.ts";
import { assertInsideLocal, deploymentFilesDir, localPaths } from "../../config/paths.ts";
import { createPool } from "../../db/client.ts";
import type { DbConnectionConfig } from "../../db/client.ts";
import { deleteAllDeployments, insertDeployment } from "../../db/deployments.repository.ts";
import { migrate } from "../../db/migrate.ts";
import {
  generateMasterKey,
  keyFingerprint,
  loadMasterKey,
  makeKeyCheck,
} from "../../storage/encryption/master-key.ts";
import { step } from "./console.ts";
import { buildManifest, confirmDeployment, fundDemoAccounts, sendDeployment } from "./deploy.ts";
import { nodeIsRunning, nodeProvider, startNode, stopNode, verifyNode } from "./hardhat-node.ts";
import type { Journal } from "./local-state.ts";
import { acquireLock, readJournal, writeFileAtomic, writeJournal } from "./local-state.ts";
import { isPortOpen, startPostgres } from "./postgres.ts";
import { seedDemoData } from "./seed.ts";

const SUPPORTED_NODE_MAJOR = 24;

export function checkPrerequisites(): void {
  const major = Number(process.versions.node.split(".")[0]);
  if (major !== SUPPORTED_NODE_MAJOR) {
    throw new Error(
      `Node.js ${SUPPORTED_NODE_MAJOR} is required; this is Node.js ${process.versions.node}. See .nvmrc.`,
    );
  }
  const agent = packageManagerAgent();
  if (agent !== null && !agent.startsWith("pnpm/")) {
    throw new Error(
      `Run this through pnpm (corepack pnpm ...), not ${agent.split(" ")[0] ?? "another package manager"}.`,
    );
  }
}

function isEmpty(config: AppConfig): boolean {
  const paths = localPaths(config);
  return (
    !existsSync(paths.masterKey) &&
    !existsSync(paths.postgresData) &&
    !existsSync(paths.journal) &&
    !existsSync(paths.manifest)
  );
}

function newJournal(config: AppConfig, keyHex: Buffer): Journal {
  return {
    version: 1,
    deploymentId: `0x${randomBytes(32).toString("hex")}`,
    chainId: config.chainId,
    masterKeyFingerprint: keyFingerprint(keyHex),
    keyCheck: makeKeyCheck(keyHex),
    createdAt: new Date().toISOString(),
    completedAt: null,
    steps: {},
  };
}

export interface BootstrapOptions {
  seed: boolean;
  // new journal may reuse the kept key
  afterReset?: boolean;
}

// journalled, so a crashed run resumes
export async function runBootstrap(
  config: AppConfig,
  options: BootstrapOptions,
): Promise<DeploymentManifest> {
  checkPrerequisites();
  const release = acquireLock(config);
  try {
    return await pipeline(config, options);
  } finally {
    release();
  }
}

async function pipeline(config: AppConfig, options: BootstrapOptions): Promise<DeploymentManifest> {
  const paths = localPaths(config);
  const published = readManifest(config);
  let journal = readJournal(config);

  if (published !== null && journal?.completedAt !== null && journal !== null) {
    throw new Error(
      `Deployment ${published.deploymentId} already exists. It is never replaced silently: ` +
        "use `pnpm dev` to run it, or `pnpm demo:reset` to destroy it and start again.",
    );
  }

  if (journal === null) {
    if (published !== null)
      throw new Error("A manifest exists without its journal. Run `pnpm demo:reset`.");
    let key = loadMasterKey(paths.masterKey);
    if (key === null) {
      // only generate secrets on a truly empty init
      if (!isEmpty(config)) {
        throw new Error(
          "Data exists under .local but the master key is missing. Restore the matching backup of .local/keys, " +
            "or run `pnpm demo:reset` to discard the data.",
        );
      }
      key = generateMasterKey(paths.masterKey);
      step("generated the master encryption key (.local/keys, never committed)");
    } else if (options.afterReset !== true && existsSync(paths.postgresData)) {
      throw new Error(
        "A database exists without a journal or manifest. Run `pnpm demo:reset` to start cleanly.",
      );
    }
    journal = newJournal(config, key);
    writeJournal(config, journal);
    step(`journal created for deployment ${journal.deploymentId}`);
  } else {
    const key = loadMasterKey(paths.masterKey);
    if (key === null || keyFingerprint(key) !== journal.masterKeyFingerprint) {
      throw new Error(
        "The master key is missing or is not the one this initialisation started with. Restore it or run `pnpm demo:reset`.",
      );
    }
    if (journal.chainId !== config.chainId) {
      throw new Error(
        `This initialisation was started for chain ${journal.chainId}; CHAIN_ID is now ${config.chainId}. Run \`pnpm demo:reset\`.`,
      );
    }
    step(`resuming the interrupted initialisation of deployment ${journal.deploymentId}`);
  }
  const current: Journal = journal;
  const record = (change: (steps: Journal["steps"]) => void) => {
    change(current.steps);
    writeJournal(config, current);
  };

  if (await isPortOpen(config.port)) {
    throw new Error(
      `Port ${config.port} is in use: stop the running application before initialising.`,
    );
  }

  const postgres = await startPostgres(config);
  const pool = createPool(postgres.connection);
  try {
    record((steps) => (steps.database = true));
    step("PostgreSQL is running from .local/postgres on loopback");

    const applied = await migrate(pool);
    record((steps) => (steps.migrated = true));
    step(
      applied.length === 0
        ? "database schema is up to date"
        : `applied migrations: ${applied.join(", ")}`,
    );

    if (!(await nodeIsRunning(config))) {
      if (current.steps.deployTxHash !== undefined) {
        throw new Error(
          "The Hardhat node stopped after the contract was deployed, so that chain is gone. Run `pnpm demo:reset`.",
        );
      }
      const pid = await startNode(config);
      record((steps) => (steps.node = { pid }));
      step(`started the Hardhat node on 127.0.0.1:${config.nodePort} (chain ${config.chainId})`);
    }
    const provider = nodeProvider(config);
    try {
      await verifyNode(config, provider);
      step("the node is interval mining on the expected chain");

      if (current.steps.deployTxHash === undefined) {
        const txHash = await sendDeployment(provider, current.deploymentId);
        record((steps) => (steps.deployTxHash = txHash));
      }
      const txHash = current.steps.deployTxHash;
      if (txHash === undefined) throw new Error("The deployment transaction was not recorded");
      const deployed = current.steps.deployed ?? (await confirmDeployment(provider, txHash));
      record((steps) => (steps.deployed = deployed));
      step(
        `FreelanceMarketplace is deployed at ${deployed.address} (block ${deployed.blockNumber})`,
      );

      const funded = await fundDemoAccounts(provider);
      record((steps) => (steps.funded = true));
      step(
        funded === 0
          ? "demo accounts are already funded"
          : `funded ${funded} demo accounts with test ETH`,
      );

      const manifest = buildManifest(current.deploymentId, config.chainId, txHash, deployed);
      const before = await provider.getBlock(deployed.blockNumber - 1);
      if (before === null || before.hash === null)
        throw new Error("Cannot read the block before the deployment");
      await insertDeployment(pool, manifest, current.keyCheck, {
        number: before.number,
        hash: before.hash,
        timestamp: before.timestamp,
      });

      if (options.seed) {
        const seeded = await seedDemoData(config, manifest, postgres.connection);
        record((steps) => (steps.seeded = true));
        step(seeded);
      }

      // published last and atomically
      writeFileAtomic(paths.manifest, JSON.stringify(manifest, null, 2));
      current.steps.published = true;
      current.completedAt = new Date().toISOString();
      writeJournal(config, current);
      step("deployment manifest published");
      return manifest;
    } finally {
      provider.destroy();
    }
  } finally {
    await pool.end();
    await postgres.stop();
  }
}

// idempotent
export async function runSeed(config: AppConfig): Promise<string> {
  const manifest = readManifest(config);
  if (manifest === null)
    throw new Error("No deployment manifest found. Run `pnpm demo:init` first.");
  const release = acquireLock(config);
  const postgres = await startPostgres(config);
  try {
    return await seedDemoData(config, manifest, postgres.connection);
  } finally {
    await postgres.stop();
    release();
  }
}

export interface ResetTarget {
  deploymentId: string | null;
  paths: string[];
}

export function describeResetTarget(config: AppConfig): ResetTarget {
  const paths = localPaths(config);
  const deploymentId =
    readManifest(config)?.deploymentId ?? readJournal(config)?.deploymentId ?? null;
  return { deploymentId, paths: [paths.filesRoot, paths.tmp, paths.manifest, paths.journal] };
}

async function removeDeploymentRows(connection: DbConnectionConfig): Promise<string[]> {
  const pool = createPool(connection);
  try {
    await migrate(pool);
    return await deleteAllDeployments(pool);
  } finally {
    await pool.end();
  }
}

// keeps the master key
export async function runReset(config: AppConfig): Promise<DeploymentManifest> {
  checkPrerequisites();
  if (await isPortOpen(config.port)) {
    throw new Error(
      `The application is still running on port ${config.port}. Stop it first, so no write is in flight.`,
    );
  }
  const release = acquireLock(config);
  try {
    const paths = localPaths(config);
    if (await stopNode(config)) step("stopped the old Hardhat node");

    if (existsSync(paths.postgresData)) {
      const postgres = await startPostgres(config);
      try {
        const removed = await removeDeploymentRows(postgres.connection);
        step(
          removed.length === 0
            ? "no deployment rows to remove"
            : `removed database rows of ${removed.join(", ")}`,
        );
        for (const id of removed) {
          rmSync(assertInsideLocal(config, deploymentFilesDir(config, id)), {
            recursive: true,
            force: true,
          });
        }
      } finally {
        await postgres.stop();
      }
    }
    // every target checked inside .local first
    for (const target of [paths.filesRoot, paths.tmp]) {
      rmSync(assertInsideLocal(config, target), { recursive: true, force: true });
    }
    rmSync(assertInsideLocal(config, paths.manifest), { force: true });
    rmSync(assertInsideLocal(config, paths.journal), { force: true });
    step("removed the old manifest, journal, and file namespace");
  } finally {
    release();
  }
  return runBootstrap(config, { seed: true, afterReset: true });
}
