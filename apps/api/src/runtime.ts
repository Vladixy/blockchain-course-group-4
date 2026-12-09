import type { Server } from "node:http";
import { ChainReader } from "./chain/reader.ts";
import { createProvider } from "./chain/provider.ts";
import type { AppConfig } from "./config/env.ts";
import { ConfigError } from "./config/env.ts";
import type { DeploymentManifest } from "./config/manifest.ts";
import { modeSettings } from "./config/modes.ts";
import { localPaths } from "./config/paths.ts";
import type { AppContext } from "./context.ts";
import { createPool } from "./db/client.ts";
import type { DbConnectionConfig } from "./db/client.ts";
import { findDeployment } from "./db/deployments.repository.ts";
import { migrate } from "./db/migrate.ts";
import { IndexerWorker } from "./indexer/worker.ts";
import { SyncMonitor } from "./indexer/sync-monitor.ts";
import { createApp } from "./server.ts";
import { createScanner } from "./storage/advisory-checks/malware-scan.ts";
import { loadMasterKey, verifyKeyCheck } from "./storage/encryption/master-key.ts";
import { FileStorage } from "./storage/file-store.ts";

// creates nothing but pending migrations; bad master key stops startup
export async function buildContext(
  config: AppConfig,
  manifest: DeploymentManifest,
  connection: DbConnectionConfig
): Promise<AppContext> {
  const db = createPool(connection);
  try {
    // a kept deployment still gets migrations added since it was created
    const applied = await migrate(db);
    if (applied.length > 0) console.log(`[startup] applied migrations: ${applied.join(", ")}`);
    const deployment = await findDeployment(db, manifest.deploymentId);
    if (deployment === null || !deployment.active) {
      throw new ConfigError(
        "The manifest's deployment is not the active one in the database. Run `pnpm demo:reset`."
      );
    }
    const master = loadMasterKey(localPaths(config).masterKey);
    if (master === null) {
      throw new ConfigError(
        "The master encryption key is missing. Restore the matching backup of .local/keys, or run `pnpm demo:reset`."
      );
    }
    if (!verifyKeyCheck(master, deployment.key_check)) {
      throw new ConfigError(
        "The master encryption key does not match this deployment's data. Restore the matching backup, or run `pnpm demo:reset`."
      );
    }
    const scanner = createScanner(config.malwareScanner, config.malwareScannerPath, (message) => {
      console.warn(`[startup] ${message}`);
    });
    return {
      config,
      mode: modeSettings(config),
      manifest,
      db,
      chain: new ChainReader(createProvider(config.rpcUrl, config.chainId), manifest),
      storage: new FileStorage(config, manifest.deploymentId, master, scanner),
      sync: new SyncMonitor(),
    };
  } catch (error) {
    await db.end();
    throw error;
  }
}

export interface RunningApplication {
  ctx: AppContext;
  indexer: IndexerWorker;
  stop: () => Promise<void>;
}

function listen(app: ReturnType<typeof createApp>, host: string, port: number): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host);
    server.once("listening", () => {
      resolve(server);
    });
    server.once("error", reject);
  });
}

function close(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => {
      resolve();
    });
    server.closeAllConnections();
  });
}

// loopback only
export async function startApplication(ctx: AppContext): Promise<RunningApplication> {
  const indexer = new IndexerWorker(ctx);
  await indexer.start();
  const app = createApp(ctx);
  const servers = [await listen(app, "127.0.0.1", ctx.config.port)];
  // browsers may resolve localhost to ipv6 first
  try {
    servers.push(await listen(app, "::1", ctx.config.port));
  } catch {
    // no ipv6 loopback, ipv4 is enough
  }
  return {
    ctx,
    indexer,
    stop: async () => {
      await Promise.all(servers.map(close));
      await indexer.stop();
      ctx.chain.provider.destroy();
      await ctx.db.end();
    },
  };
}
