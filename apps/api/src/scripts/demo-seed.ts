import { loadConfig, loadEnvFile } from "../config/env.ts";
import { runSeed } from "./lib/bootstrap.ts";
import { heading, runScript, step } from "./lib/console.ts";

runScript(async () => {
  loadEnvFile();
  const config = loadConfig();
  heading("demo:seed");
  step(await runSeed(config));
});
