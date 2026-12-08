import { envFlag, loadConfig, loadEnvFile } from "../config/env.ts";
import { describeResetTarget, runReset } from "./lib/bootstrap.ts";
import { confirmExact, heading, runScript, step } from "./lib/console.ts";

const CONFIRM_WORD = "RESET";

// local only, no http reset endpoint
runScript(async () => {
  loadEnvFile();
  const config = loadConfig();
  const target = describeResetTarget(config);
  heading("demo:reset");
  console.log(`This destroys deployment ${target.deploymentId ?? "(none published)"}:`);
  console.log("  - the Hardhat node and its whole chain (orders, payments, licences)");
  console.log("  - every database row of the deployment (members, listings, orders, sessions)");
  for (const path of target.paths) console.log(`  - ${path}`);
  console.log(
    "The master key and the PostgreSQL installation are kept. Nothing outside .local is touched.",
  );

  // DEMO_RESET_CONFIRM is for automated tests
  const confirmed = envFlag("DEMO_RESET_CONFIRM") || (await confirmExact("", CONFIRM_WORD));
  if (!confirmed) throw new Error("Not confirmed; nothing was changed.");

  const manifest = await runReset(config);
  heading("Reset complete");
  step(`new deployment ${manifest.deploymentId} at ${manifest.contractAddress}`);
  step(
    "MetaMask users: clear the activity and nonce data of each demo account (Settings > Advanced)",
  );
});
