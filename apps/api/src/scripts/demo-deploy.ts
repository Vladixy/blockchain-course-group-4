import { loadConfig, loadEnvFile } from "../config/env.ts";
import { runBootstrap } from "./lib/bootstrap.ts";
import { heading, runScript, step } from "./lib/console.ts";

// never replaces a live deployment
runScript(async () => {
  loadEnvFile();
  const config = loadConfig();
  heading(`demo:deploy (chain ${config.chainId})`);
  const manifest = await runBootstrap(config, { seed: false });
  step(
    `deployment ${manifest.deploymentId} at ${manifest.contractAddress}; run \`pnpm demo:seed\` for demo data`,
  );
});
