import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import type { AppConfig } from "../../config/env.ts";
import { localPaths } from "../../config/paths.ts";
import type { DbConnectionConfig } from "../../db/client.ts";
import { ensureDbConfig } from "./local-state.ts";

const START_TIMEOUT_SECONDS = 60;
const STOP_TIMEOUT_SECONDS = 30;

export function isPortOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const finish = (open: boolean) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(1000, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

export interface RunningPostgres {
  connection: DbConnectionConfig;
  // only if this call started it
  stop: () => Promise<void>;
}

function pgCtl(): string {
  // binaries sit in @embedded-postgres/<os>-<arch>
  const library = createRequire(import.meta.url).resolve("embedded-postgres");
  const os = process.platform === "win32" ? "windows" : process.platform;
  const program = process.platform === "win32" ? "pg_ctl.exe" : "pg_ctl";
  let dir = dirname(library);
  while (dirname(dir) !== dir) {
    const candidate = join(
      dir,
      "@embedded-postgres",
      `${os}-${process.arch}`,
      "native",
      "bin",
      program,
    );
    if (existsSync(candidate)) return candidate;
    dir = dirname(dir);
  }
  throw new Error(`The PostgreSQL binaries for ${os}-${process.arch} are not installed`);
}

function runPgCtl(args: string[]): boolean {
  const result = spawnSync(pgCtl(), args, { stdio: "ignore", windowsHide: true });
  return result.status === 0;
}

function hasPidFile(config: AppConfig): boolean {
  return existsSync(join(localPaths(config).postgresData, "postmaster.pid"));
}

// fast shutdown, so the port is released
export function stopPostgres(config: AppConfig): boolean {
  if (!hasPidFile(config)) return false;
  return runPgCtl([
    "stop",
    "-D",
    localPaths(config).postgresData,
    "-m",
    "fast",
    "-w",
    "-t",
    String(STOP_TIMEOUT_SECONDS),
  ]);
}

// reuses our running server, leaves it running
export async function startPostgres(config: AppConfig): Promise<RunningPostgres> {
  const connection = ensureDbConfig(config);
  const paths = localPaths(config);
  const dataDir = paths.postgresData;
  if (await isPortOpen(connection.port)) {
    // ours only if the pid file is here
    if (!hasPidFile(config)) {
      throw new Error(
        `Port ${connection.port} is used by a program that is not this project's PostgreSQL. Stop it, or set DB_PORT.`,
      );
    }
    return { connection, stop: async () => undefined };
  }

  // library inits the cluster; pg_ctl runs it
  const cluster = new EmbeddedPostgres({
    databaseDir: dataDir,
    port: connection.port,
    user: connection.user,
    password: connection.password,
    authMethod: "scram-sha-256",
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => undefined,
    onError: () => undefined,
  });
  if (!existsSync(join(dataDir, "PG_VERSION"))) {
    mkdirSync(dataDir, { recursive: true });
    await cluster.initialise();
  }

  mkdirSync(paths.logs, { recursive: true });
  const started = runPgCtl([
    "start",
    "-D",
    dataDir,
    "-l",
    join(paths.logs, "postgres.log"),
    "-o",
    `-p ${connection.port} -c listen_addresses=127.0.0.1`,
    "-w",
    "-t",
    String(START_TIMEOUT_SECONDS),
  ]);
  if (!started || !(await isPortOpen(connection.port))) {
    throw new Error(`PostgreSQL did not start; see ${join(paths.logs, "postgres.log")}`);
  }

  const admin = cluster.getPgClient("postgres", "127.0.0.1");
  await admin.connect();
  try {
    const found = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [
      connection.database,
    ]);
    if (found.rowCount === 0) {
      // name is generated, not user input
      await admin.query(`CREATE DATABASE "${connection.database}"`);
    }
  } finally {
    await admin.end();
  }

  return {
    connection,
    stop: async () => {
      stopPostgres(config);
    },
  };
}
