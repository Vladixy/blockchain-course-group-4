import { spawn, spawnSync } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

/*
 * The browser tests run their own deployment under .local/test-e2e on their own ports, started
 * and reset with the same operator scripts a person uses. They never touch the demo on port 3000.
 */
export const REPO_ROOT = resolve(import.meta.dirname, "../../../../..");
const LOCAL_DIR = ".local/test-e2e";
const PORT = 3200;
// own build: rebuilding dist would swap files under a running ./DEPLOY
const WEB_DIST = "dist-e2e";

export const BASE_URL = `http://localhost:${PORT}`;

const STACK_ENV: Readonly<Record<string, string>> = {
  LOCAL_DIR,
  PORT: String(PORT),
  NODE_RPC_PORT: "8745",
  DB_PORT: "54529",
  USE_DEV_WALLET: "true",
  APP_DEPLOYED: "false",
  // pinned: .env may still hold a tunnel origin from ./DEPLOY
  PUBLIC_ORIGIN: BASE_URL,
  MALWARE_SCANNER: "none",
  DEMO_RESET_CONFIRM: "true",
  WEB_DIST,
  // every browser profile connects from ::1 and shares one budget; real users each get 600
  API_RATE_LIMIT: "6000",
};

/** Build the web application from the current sources, so no stale bundle is tested. */
export function buildWeb(): void {
  const webDir = resolve(REPO_ROOT, "apps/web");
  const require = createRequire(resolve(webDir, "package.json"));
  const vite = resolve(dirname(require.resolve("vite/package.json")), "bin", "vite.js");
  const result = spawnSync(process.execPath, [vite, "build"], {
    cwd: webDir,
    env: { ...process.env, WEB_DIST },
    stdio: "inherit",
  });
  if (result.status !== 0)
    throw new Error(`Building the web application failed (exit ${String(result.status)})`);
}

function script(name: string): string {
  return resolve(REPO_ROOT, "apps/api/src/scripts", `${name}.ts`);
}

/** Run one operator script to its end and fail loudly if it fails. */
export function runScript(name: string, args: string[] = []): string {
  const result = spawnSync(process.execPath, [script(name), ...args], {
    cwd: REPO_ROOT,
    env: { ...process.env, ...STACK_ENV },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `${name} failed (exit ${String(result.status)}):\n${result.stdout}\n${result.stderr}`,
    );
  }
  return result.stdout;
}

async function isReady(): Promise<boolean> {
  try {
    const response = await fetch(`${BASE_URL}/api/v1/health`);
    const body: unknown = await response.json();
    return typeof body === "object" && body !== null && "ready" in body && body.ready === true;
  } catch {
    return false;
  }
}

async function waitUntil(
  check: () => Promise<boolean>,
  what: string,
  timeoutMs = 180_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

export class Stack {
  private server: ChildProcess | null = null;
  private log = "";

  /** A fresh deployment: first initialisation, or a full reset of the previous test run. */
  prepare(): void {
    const initialised = existsSync(resolve(REPO_ROOT, LOCAL_DIR, "manifest.json"));
    runScript(initialised ? "demo-reset" : "demo-init");
  }

  /** `pnpm start`: API, indexer, and the built web application. */
  async startServer(): Promise<void> {
    this.log = "";
    const child = spawn(process.execPath, [script("dev")], {
      cwd: REPO_ROOT,
      env: { ...process.env, ...STACK_ENV },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", (chunk: Buffer) => (this.log += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (this.log += chunk.toString()));
    this.server = child;
    try {
      await waitUntil(async () => {
        if (child.exitCode !== null) throw new Error(`The server exited:\n${this.log}`);
        return isReady();
      }, "the server to be ready");
    } catch (error) {
      await this.stopServer();
      throw error;
    }
  }

  async stopServer(): Promise<void> {
    const child = this.server;
    this.server = null;
    if (child === null || child.exitCode !== null) return;
    const exited = new Promise((done) => child.once("exit", done));
    child.kill();
    await exited;
    await waitUntil(async () => !(await isReady()), "the server to stop", 20_000);
  }

  /** Operator time travel on the local node, as in the demonstration. */
  advanceTime(amount: string): void {
    runScript("demo-advance-time", [amount]);
  }

  /** Destroy the deployment and create a new one on a clean chain. */
  reset(): void {
    runScript("demo-reset");
  }

  /** Stop everything this run started. The data stays for inspection until the next run. */
  async shutdown(): Promise<void> {
    await this.stopServer();
    runScript("demo-stop");
  }

  serverLog(): string {
    return this.log;
  }
}
