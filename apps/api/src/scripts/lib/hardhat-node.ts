import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { JsonRpcProvider } from "ethers";
import type { AppConfig } from "../../config/env.ts";
import { childEnv } from "../../config/env.ts";
import { localPaths } from "../../config/paths.ts";
import { createProvider } from "../../chain/provider.ts";
import { isPortOpen } from "./postgres.ts";

const START_TIMEOUT_MS = 60_000;
const POLL_MS = 500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function contractsDir(config: AppConfig): string {
  return join(config.repoRoot, "packages", "contracts");
}

function hardhatCli(config: AppConfig): string {
  const require = createRequire(join(contractsDir(config), "package.json"));
  // cli is only a bin; find root via main entry
  const entry = require.resolve("hardhat");
  let dir = dirname(entry);
  while (
    !existsSync(join(dir, "package.json")) ||
    !readFileSync(join(dir, "package.json"), "utf8").includes('"name": "hardhat"')
  ) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error("Cannot locate the hardhat package");
    dir = parent;
  }
  return join(dir, "dist", "src", "cli.js");
}

export async function nodeIsRunning(config: AppConfig): Promise<boolean> {
  return isPortOpen(config.nodePort);
}

export async function verifyNode(config: AppConfig, provider: JsonRpcProvider): Promise<void> {
  // send() returns any
  const chainIdHex: unknown = await provider.send("eth_chainId", []);
  if (typeof chainIdHex !== "string" || Number(chainIdHex) !== config.chainId) {
    throw new Error(
      `The node at ${config.rpcUrl} reports chain ${String(chainIdHex)}, expected ${config.chainId}`,
    );
  }
  const client: unknown = await provider.send("web3_clientVersion", []);
  if (typeof client !== "string" || !client.toLowerCase().includes("hardhat")) {
    throw new Error(`The node at ${config.rpcUrl} is not a Hardhat node (${String(client)})`);
  }
  const first = await provider.getBlockNumber();
  await sleep(2500);
  const second = await provider.getBlockNumber();
  if (second <= first) {
    throw new Error(
      "The node is not interval mining: its block height does not advance on its own",
    );
  }
}

// detached so the chain outlives the script
export async function startNode(config: AppConfig): Promise<number> {
  if (await nodeIsRunning(config)) {
    throw new Error(`Port ${config.nodePort} is already in use; cannot start a fresh node`);
  }
  const paths = localPaths(config);
  mkdirSync(paths.logs, { recursive: true });
  const log = openSync(join(paths.logs, "hardhat-node.log"), "a");
  const child = spawn(
    process.execPath,
    [hardhatCli(config), "node", "--hostname", "127.0.0.1", "--port", String(config.nodePort)],
    {
      cwd: contractsDir(config),
      env: childEnv({ NODE_CHAIN_ID: String(config.chainId) }),
      detached: true,
      stdio: ["ignore", log, log],
      windowsHide: true,
    },
  );
  if (child.pid === undefined) throw new Error("Could not start the Hardhat node");
  child.unref();
  writeFileSync(paths.nodePid, String(child.pid));

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (await nodeIsRunning(config)) return child.pid;
    await sleep(POLL_MS);
  }
  throw new Error(`The Hardhat node did not answer on port ${config.nodePort}; see ${paths.logs}`);
}

// never kills a process we did not start
export async function stopNode(config: AppConfig): Promise<boolean> {
  const paths = localPaths(config);
  if (!existsSync(paths.nodePid)) {
    if (await nodeIsRunning(config)) {
      throw new Error(
        `Something is listening on port ${config.nodePort} but this project has no record of starting it. Stop it by hand.`,
      );
    }
    return false;
  }
  const pid = Number(readFileSync(paths.nodePid, "utf8").trim());
  try {
    process.kill(pid);
  } catch {
    // already gone
  }
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline && (await nodeIsRunning(config))) await sleep(POLL_MS);
  rmSync(paths.nodePid, { force: true });
  if (await nodeIsRunning(config))
    throw new Error(`The node on port ${config.nodePort} did not stop`);
  return true;
}

export function nodeProvider(config: AppConfig): JsonRpcProvider {
  return createProvider(config.rpcUrl, config.chainId);
}
