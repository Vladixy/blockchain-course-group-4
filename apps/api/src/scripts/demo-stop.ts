import { loadConfig, loadEnvFile } from "../config/env.ts";
import { heading, runScript, step } from "./lib/console.ts";
import { stopNode } from "./lib/hardhat-node.ts";
import { stopPostgres } from "./lib/postgres.ts";

runScript(async () => {
  loadEnvFile();
  const config = loadConfig();
  heading("demo:stop");
  step(
    stopPostgres(config)
      ? "stopped PostgreSQL. Its data is kept."
      : "PostgreSQL of this project was not running",
  );
  if (await stopNode(config)) {
    step(
      "stopped the Hardhat node. Its chain lived in memory and is gone: run `pnpm demo:reset` before the next session.",
    );
  } else {
    step("no Hardhat node of this project was running");
  }
});
