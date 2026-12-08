import { join, resolve } from "node:path";
import type { AppConfig } from "./env.ts";
import { isInside } from "./env.ts";

// all under git-ignored .local
export interface LocalPaths {
  root: string;
  postgresData: string;
  dbConfig: string;
  masterKey: string;
  journal: string;
  manifest: string;
  lock: string;
  nodePid: string;
  logs: string;
  tmp: string;
  bin: string;
  filesRoot: string;
}

export function localPaths(config: AppConfig): LocalPaths {
  const root = config.localDir;
  return {
    root,
    postgresData: join(root, "postgres"),
    dbConfig: join(root, "db.json"),
    masterKey: join(root, "keys", "master.key"),
    journal: join(root, "journal.json"),
    manifest: join(root, "manifest.json"),
    lock: join(root, "init.lock"),
    nodePid: join(root, "node.pid"),
    logs: join(root, "logs"),
    tmp: join(root, "tmp"),
    bin: join(root, "bin"),
    filesRoot: join(root, "files"),
  };
}

export function deploymentFilesDir(config: AppConfig, deploymentId: string): string {
  if (!/^0x[0-9a-f]{64}$/.test(deploymentId)) throw new Error("Invalid deployment id");
  return join(localPaths(config).filesRoot, deploymentId);
}

// guard before every delete
export function assertInsideLocal(config: AppConfig, target: string): string {
  const resolved = resolve(target);
  if (!isInside(config.localDir, resolved) || resolved === resolve(config.localDir, "..")) {
    throw new Error(`Refusing to touch ${resolved}: it is outside ${config.localDir}`);
  }
  return resolved;
}
