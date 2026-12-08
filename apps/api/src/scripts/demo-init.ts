import { loadConfig, loadEnvFile } from "../config/env.ts";
import { runBootstrap } from "./lib/bootstrap.ts";
import { heading, runScript, step } from "./lib/console.ts";

runScript(async () => {
  loadEnvFile();
  const config = loadConfig();
  heading(`demo:init (${config.deployed ? "deployed" : "local"} mode, chain ${config.chainId})`);
  const manifest = await runBootstrap(config, { seed: true });
  heading("Ready");
  step(`deployment ${manifest.deploymentId}`);
  step(`contract ${manifest.contractAddress}`);
  step(
    "the Hardhat node keeps running in the background; `pnpm demo:stop` stops it (and loses the chain)",
  );
  step("next: `pnpm dev`, then open " + config.publicOrigin);
});
