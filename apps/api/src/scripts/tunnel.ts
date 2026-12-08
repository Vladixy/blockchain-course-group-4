import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { arch, platform } from "node:os";
import { join } from "node:path";
import { loadConfig, loadEnvFile } from "../config/env.ts";
import { localPaths } from "../config/paths.ts";
import { heading, step } from "./lib/console.ts";

const RELEASE_BASE = "https://github.com/cloudflare/cloudflared/releases/latest/download";
const ASSETS: Readonly<Record<string, string>> = {
  "win32-x64": "cloudflared-windows-amd64.exe",
  "linux-x64": "cloudflared-linux-amd64",
  "linux-arm64": "cloudflared-linux-arm64",
};
const URL_PATTERN = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;

async function ensureBinary(binDir: string): Promise<string> {
  const asset = ASSETS[`${platform()}-${arch()}`];
  if (asset === undefined) {
    throw new Error(
      `No automatic cloudflared download for ${platform()}-${arch()}. Put the cloudflared program into ${binDir} yourself.`,
    );
  }
  const target = join(binDir, asset);
  if (existsSync(target)) return target;
  mkdirSync(binDir, { recursive: true });
  step(`downloading ${asset} from Cloudflare's GitHub releases into .local/bin`);
  const response = await fetch(`${RELEASE_BASE}/${asset}`, { redirect: "follow" });
  if (!response.ok) throw new Error(`Download failed with HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const partial = `${target}.part`;
  writeFileSync(partial, bytes);
  renameSync(partial, target);
  if (platform() !== "win32") chmodSync(target, 0o755);
  step(
    `saved (${bytes.length} bytes, sha256 ${createHash("sha256").update(readFileSync(target)).digest("hex")})`,
  );
  return target;
}

async function main(): Promise<void> {
  loadEnvFile();
  const config = loadConfig();
  heading("tunnel");
  const binary = await ensureBinary(localPaths(config).bin);
  // app port only, never the hardhat node
  const child = spawn(
    binary,
    ["tunnel", "--no-autoupdate", "--url", `http://localhost:${config.port}`],
    {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  let announced = false;
  const scan = (chunk: Buffer) => {
    const match = URL_PATTERN.exec(chunk.toString("utf8"));
    if (match === null || announced) return;
    announced = true;
    const url = match[0];
    heading(`Public URL: ${url}`);
    step("put these two lines into the .env file in the repository root:");
    console.log(`      APP_DEPLOYED=true\n      PUBLIC_ORIGIN=${url}`);
    step(
      "the deployed chain ID is 31338: if the current deployment was made in local mode, run `pnpm demo:reset`",
    );
    step("then start the server in another terminal: `pnpm build` and `pnpm start`");
    step(`team members add a MetaMask network with RPC URL ${url}/rpc and chain ID 31338`);
    step("keep this window open: the URL lives as long as this process. Ctrl+C closes the tunnel.");
  };
  child.stdout.on("data", scan);
  child.stderr.on("data", scan);
  process.on("SIGINT", () => child.kill());
  await new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => {
      if (announced || code === 0) resolve();
      else
        reject(new Error(`cloudflared exited with code ${String(code)} before a URL was assigned`));
    });
  });
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(`\nFailed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  },
);
