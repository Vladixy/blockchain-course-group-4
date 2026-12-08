import { ChainReader } from "../chain/reader.ts";
import type { AppConfig } from "../config/env.ts";
import { loadConfig, loadEnvFile } from "../config/env.ts";
import type { DeploymentManifest } from "../config/manifest.ts";
import { readManifest } from "../config/manifest.ts";
import { runBootstrap, runReset } from "./lib/bootstrap.ts";
import { heading, runScript, step } from "./lib/console.ts";
import { nodeIsRunning, nodeProvider } from "./lib/hardhat-node.ts";

// null when the published deployment can be served as it is
async function unusable(config: AppConfig, manifest: DeploymentManifest): Promise<string | null> {
  if (manifest.chainId !== config.chainId) {
    return `it was made for chain ${manifest.chainId}, this mode runs chain ${config.chainId}`;
  }
  if (!(await nodeIsRunning(config))) {
    return `no Hardhat node answers on port ${config.nodePort}, so its chain is gone`;
  }
  const provider = nodeProvider(config);
  try {
    return await new ChainReader(provider, manifest).identityProblem();
  } catch {
    return `the node on port ${config.nodePort} does not answer`;
  } finally {
    provider.destroy();
  }
}

// for the DEV and DEPLOY launchers: keep a live deployment, replace a dead one
runScript(async () => {
  loadEnvFile();
  const config = loadConfig();
  heading(`demo:ensure (${config.deployed ? "deployed" : "local"} mode, chain ${config.chainId})`);

  const manifest = readManifest(config);
  if (manifest === null) {
    step("no finished deployment yet: creating one");
    try {
      await runBootstrap(config, { seed: true });
    } catch (error) {
      // an unfinished one holds nothing worth keeping
      step(`it could not be finished (${error instanceof Error ? error.message : String(error)})`);
      step("starting over");
      await runReset(config);
    }
    return;
  }

  const problem = await unusable(config, manifest);
  if (problem === null) {
    step(`deployment ${manifest.deploymentId} is intact: keeping it`);
    return;
  }
  step(`deployment ${manifest.deploymentId} cannot be continued: ${problem}`);
  step("replacing it with a fresh one (database rows and files of the old one are removed)");
  await runReset(config);
});
