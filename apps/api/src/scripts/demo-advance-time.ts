import { loadConfig, loadEnvFile, scriptArguments } from "../config/env.ts";
import { heading, runScript, step } from "./lib/console.ts";
import { nodeProvider } from "./lib/hardhat-node.ts";

const UNITS: Readonly<Record<string, number>> = { s: 1, m: 60, h: 3600, d: 86_400 };

function parseDuration(text: string | undefined): number {
  const match = /^([1-9][0-9]*)([smhd])?$/.exec(text ?? "");
  if (match === null)
    throw new Error("Usage: pnpm demo:advance-time <amount>[s|m|h|d], for example 2d or 3600");
  return Number(match[1]) * (UNITS[match[2] ?? "s"] ?? 1);
}

// loopback only; the rpc gateway refuses these
runScript(async () => {
  loadEnvFile();
  const config = loadConfig();
  const seconds = parseDuration(scriptArguments()[0]);
  const provider = nodeProvider(config);
  try {
    const before = await provider.getBlock("latest");
    await provider.send("evm_increaseTime", [`0x${seconds.toString(16)}`]);
    await provider.send("evm_mine", []);
    const after = await provider.getBlock("latest");
    heading("demo:advance-time");
    step(
      `chain time moved from ${before?.timestamp ?? "?"} to ${after?.timestamp ?? "?"} (+${seconds} s)`,
    );
  } finally {
    provider.destroy();
  }
});
