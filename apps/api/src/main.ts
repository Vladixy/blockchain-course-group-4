import type { ChildProcess } from "node:child_process";
import { ConfigError, loadConfig, loadEnvFile } from "./config/env.ts";
import { requireManifest } from "./config/manifest.ts";
import { buildContext, startApplication } from "./runtime.ts";
import { nodeIsRunning } from "./scripts/lib/hardhat-node.ts";
import { startPostgres } from "./scripts/lib/postgres.ts";
import { buildWeb, watchWeb, webIsBuilt } from "./scripts/lib/web-build.ts";

export interface RunOptions {
  // rebuild web on change
  watch: boolean;
}

// never deploys, seeds or erases
export async function run(options: RunOptions): Promise<void> {
  loadEnvFile();
  const config = loadConfig();
  const manifest = requireManifest(config);

  if (!(await nodeIsRunning(config))) {
    throw new ConfigError(
      `No Hardhat node answers on 127.0.0.1:${config.nodePort}. Its chain lived in memory, so this deployment ` +
        "cannot be continued: run `pnpm demo:reset` to create a fresh one.",
    );
  }

  const postgres = await startPostgres(config);
  let watcher: ChildProcess | null = null;
  try {
    const ctx = await buildContext(config, manifest, postgres.connection);
    const problem = await ctx.chain.identityProblem();
    if (problem !== null) {
      await ctx.db.end();
      throw new ConfigError(`${problem}. Run \`pnpm demo:reset\` to create a fresh deployment.`);
    }
    if (options.watch) watcher = watchWeb(config);
    else if (!webIsBuilt(config)) buildWeb(config);

    const application = await startApplication(ctx);
    console.log(
      `\n/// ${config.deployed ? "deployed" : "local"} mode · chain ${config.chainId} · deployment ${manifest.deploymentId}`,
    );
    console.log(`  - application: ${config.publicOrigin}  (listening on 127.0.0.1:${config.port})`);
    console.log(`  - wallet RPC URL: ${ctx.mode.advertisedRpcUrl}`);
    console.log(
      `  - wallet: ${config.useDevWallet ? "DEV WALLET (demo keys in the browser, no extension)" : "MetaMask"}`,
    );
    if (config.deployed && config.useDevWallet) {
      console.warn(
        "  ! anyone with the public link can act as every demo account, admin and arbitrator included.\n" +
          "    Remove USE_DEV_WALLET from .env and restart to require MetaMask.",
      );
    }
    console.log(`  - malware scanner: ${ctx.storage.scanner.name}`);
    console.log("  - press Ctrl+C to stop\n");

    let stopping = false;
    const shutdown = () => {
      if (stopping) return;
      stopping = true;
      watcher?.kill();
      void application
        .stop()
        .then(() => postgres.stop())
        .finally(() => process.exit(0));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (error) {
    watcher?.kill();
    await postgres.stop();
    throw error;
  }
}

if (import.meta.main) {
  run({ watch: false }).catch((error: unknown) => {
    console.error(`\nFailed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
