import { randomBytes } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
import type { AppConfig } from "../../config/env.ts";
import { localPaths } from "../../config/paths.ts";
import type { DbConnectionConfig } from "../../db/client.ts";

export function writeFileAtomic(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  writeFileSync(temporary, content, { mode: 0o600 });
  renameSync(temporary, path);
}

// never holds a secret
export interface Journal {
  version: 1;
  deploymentId: string;
  chainId: number;
  masterKeyFingerprint: string;
  keyCheck: string;
  createdAt: string;
  completedAt: string | null;
  steps: {
    database?: true;
    migrated?: true;
    node?: { pid: number };
    deployTxHash?: string;
    deployed?: {
      address: string;
      blockNumber: number;
      blockHash: string;
      genesisBlockHash: string;
    };
    funded?: true;
    seeded?: true;
    published?: true;
  };
}

export function readJournal(config: AppConfig): Journal | null {
  const path = localPaths(config).journal;
  if (!existsSync(path)) return null;
  // only written by this module
  return JSON.parse(readFileSync(path, "utf8")) as Journal;
}

export function writeJournal(config: AppConfig, journal: Journal): void {
  writeFileAtomic(localPaths(config).journal, JSON.stringify(journal, null, 2));
}

interface StoredDbConfig {
  user: string;
  password: string;
  database: string;
}

export function readDbConfig(config: AppConfig): DbConnectionConfig | null {
  const path = localPaths(config).dbConfig;
  if (!existsSync(path)) return null;
  // only written by ensureDbConfig
  const stored = JSON.parse(readFileSync(path, "utf8")) as StoredDbConfig;
  return { host: "127.0.0.1", port: config.dbPort, ...stored };
}

export function ensureDbConfig(config: AppConfig): DbConnectionConfig {
  const existing = readDbConfig(config);
  if (existing !== null) return existing;
  const stored: StoredDbConfig = {
    user: "group4",
    password: randomBytes(24).toString("base64url"),
    database: "group4",
  };
  writeFileAtomic(localPaths(config).dbConfig, JSON.stringify(stored, null, 2));
  return { host: "127.0.0.1", port: config.dbPort, ...stored };
}

function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// takes over locks of dead processes
export function acquireLock(config: AppConfig): () => void {
  const path = localPaths(config).lock;
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path)) {
    const holder = Number(readFileSync(path, "utf8").trim());
    if (Number.isInteger(holder) && holder !== process.pid && processIsAlive(holder)) {
      throw new Error(
        `Another initialisation is running (process ${holder}). Wait for it to finish.`,
      );
    }
    rmSync(path);
  }
  const handle = openSync(path, "wx");
  writeFileSync(handle, String(process.pid));
  closeSync(handle);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    rmSync(path, { force: true });
  };
}
