import { scriptArguments } from "../config/env.ts";
import { run } from "../main.ts";

run({ watch: scriptArguments().includes("--watch") }).catch((error: unknown) => {
  console.error(`\nFailed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
