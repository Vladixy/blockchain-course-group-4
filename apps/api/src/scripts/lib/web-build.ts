import { spawn, spawnSync } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import type { AppConfig } from "../../config/env.ts";
import { childEnv } from "../../config/env.ts";

function webDir(config: AppConfig): string {
  return join(config.repoRoot, "apps", "web");
}

// vite.config.ts picks output and cache folder from it
function viteEnv(config: AppConfig): NodeJS.ProcessEnv {
  return childEnv({ WEB_DIST: basename(config.webDistDir) });
}

function viteCli(config: AppConfig): string {
  const require = createRequire(join(webDir(config), "package.json"));
  return join(dirname(require.resolve("vite/package.json")), "bin", "vite.js");
}

export function webIsBuilt(config: AppConfig): boolean {
  return existsSync(join(config.webDistDir, "index.html"));
}

// served by the api, no second origin
export function buildWeb(config: AppConfig): void {
  const result = spawnSync(process.execPath, [viteCli(config), "build"], {
    cwd: webDir(config),
    env: viteEnv(config),
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.status !== 0) throw new Error("Building the web application failed");
}

// no hot reload; refresh the browser
export function watchWeb(config: AppConfig): ChildProcess {
  return spawn(process.execPath, [viteCli(config), "build", "--watch"], {
    cwd: webDir(config),
    env: viteEnv(config),
    stdio: "inherit",
    windowsHide: true,
  });
}
