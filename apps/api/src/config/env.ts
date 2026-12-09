import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { FILE_LIMITS, MALWARE_SCANNERS } from "@group4/shared";
import type { MalwareScanner } from "@group4/shared";

export class ConfigError extends Error {}

export interface AppConfig {
  deployed: boolean;
  publicOrigin: string;
  chainId: number;
  maxFinalFileBytes: number;
  storageQuotaBytes: number;
  useSoftDelete: boolean;
  malwareScanner: MalwareScanner;
  malwareScannerPath: string | null;
  useDevWallet: boolean;
  // requests per minute per client address under /api/v1
  apiRateLimit: number;
  // overridable so tests run beside a demo
  port: number;
  nodePort: number;
  dbPort: number;
  rpcUrl: string;
  repoRoot: string;
  // always inside <repo>/.local
  localDir: string;
  webDistDir: string;
}

export type EnvSource = Record<string, string | undefined>;

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const LOCAL_ROOT = join(REPO_ROOT, ".local");
const LOCAL_CHAIN_ID = 31337;
const DEPLOYED_CHAIN_ID = 31338;

const booleanText = z.enum(["true", "false"]).transform((value) => value === "true");
const positiveInt = z
  .string()
  .regex(/^[1-9][0-9]*$/, "must be a positive integer")
  .transform((value) => Number(value))
  .refine((value) => Number.isSafeInteger(value), "is too large");
const port = positiveInt.refine((value) => value < 65536, "must be a port number");
// folder name under apps/web; vite.config.ts reads the same variable
const webDistName = z.string().regex(/^dist(-[a-z0-9]+)?$/, "must be dist or dist-<name>");

function read<T>(env: EnvSource, name: string, schema: z.ZodType<T>, fallback: T): T {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const reason = parsed.error.issues[0]?.message ?? "is invalid";
    throw new ConfigError(`${name} ${reason} (got "${raw}")`);
  }
  return parsed.data;
}

export function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function resolveLocalDir(env: EnvSource): string {
  const raw = env["LOCAL_DIR"];
  const candidate = raw === undefined || raw === "" ? LOCAL_ROOT : resolve(REPO_ROOT, raw);
  if (!isInside(LOCAL_ROOT, candidate)) {
    throw new ConfigError(`LOCAL_DIR must stay inside ${LOCAL_ROOT} (got "${candidate}")`);
  }
  return candidate;
}

function defaultScanner(platform: string): MalwareScanner {
  return platform === "win32" ? "defender" : "none";
}

function readOrigin(env: EnvSource, deployed: boolean, appPort: number): string {
  const fallback = `http://localhost:${appPort}`;
  const raw = env["PUBLIC_ORIGIN"];
  if (raw === undefined || raw === "") {
    if (deployed) throw new ConfigError("PUBLIC_ORIGIN is required when APP_DEPLOYED=true");
    return fallback;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfigError(`PUBLIC_ORIGIN is not a URL (got "${raw}")`);
  }
  if (url.origin !== raw) {
    throw new ConfigError(
      `PUBLIC_ORIGIN must be a bare origin without a trailing slash or path (got "${raw}")`
    );
  }
  if (deployed && url.protocol !== "https:") {
    throw new ConfigError("PUBLIC_ORIGIN must be an https:// URL when APP_DEPLOYED=true");
  }
  return raw;
}

export function loadConfig(env: EnvSource = process.env, platform: string = process.platform): AppConfig {
  const deployed = read(env, "APP_DEPLOYED", booleanText, false);
  // allowed when deployed too: demo keys ship in the web bundle anyway, chain is throwaway
  const useDevWallet = read(env, "USE_DEV_WALLET", booleanText, false);

  const appPort = read(env, "PORT", port, 3000);
  const nodePort = read(env, "NODE_RPC_PORT", port, 8545);
  const dbPort = read(env, "DB_PORT", port, 54329);
  const chainId = read(env, "CHAIN_ID", positiveInt, deployed ? DEPLOYED_CHAIN_ID : LOCAL_CHAIN_ID);

  const maxFinalFileBytes = read(
    env,
    "MAX_FINAL_FILE_BYTES",
    positiveInt,
    FILE_LIMITS.defaultMaxFinalFileBytes
  );
  if (maxFinalFileBytes > FILE_LIMITS.hardCapFinalFileBytes) {
    throw new ConfigError(
      `MAX_FINAL_FILE_BYTES may not exceed ${FILE_LIMITS.hardCapFinalFileBytes} (80 MiB): ` +
        "Cloudflare caps a request body at 100 MB and the upload also carries the preview source"
    );
  }
  const storageQuotaBytes = read(
    env,
    "STORAGE_QUOTA_BYTES",
    positiveInt,
    FILE_LIMITS.defaultStorageQuotaBytes
  );

  const malwareScanner = read(env, "MALWARE_SCANNER", z.enum(MALWARE_SCANNERS), defaultScanner(platform));
  const scannerPathRaw = env["MALWARE_SCANNER_PATH"];
  let malwareScannerPath = scannerPathRaw === undefined || scannerPathRaw === "" ? null : scannerPathRaw;
  if (malwareScanner === "defender" && malwareScannerPath === null) {
    // ships with windows at this path
    malwareScannerPath = join(env["ProgramFiles"] ?? "C:\\Program Files", "Windows Defender", "MpCmdRun.exe");
  }
  if (malwareScanner === "clamav" && malwareScannerPath === null) {
    throw new ConfigError("MALWARE_SCANNER_PATH is required when MALWARE_SCANNER=clamav");
  }

  return {
    deployed,
    publicOrigin: readOrigin(env, deployed, appPort),
    chainId,
    maxFinalFileBytes,
    storageQuotaBytes,
    useSoftDelete: read(env, "USE_SOFT_DELETE", booleanText, true),
    malwareScanner,
    malwareScannerPath,
    useDevWallet,
    apiRateLimit: read(env, "API_RATE_LIMIT", positiveInt, 600),
    port: appPort,
    nodePort,
    dbPort,
    rpcUrl: `http://127.0.0.1:${nodePort}`,
    repoRoot: REPO_ROOT,
    localDir: resolveLocalDir(env),
    webDistDir: join(REPO_ROOT, "apps", "web", read(env, "WEB_DIST", webDistName, "dist")),
  };
}

// shell values win
export function loadEnvFile(): void {
  const path = join(REPO_ROOT, ".env");
  if (existsSync(path)) process.loadEnvFile(path);
}

// here so only config reads env
export function envFlag(name: string): boolean {
  return process.env[name] === "true";
}

export function childEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  return { ...process.env, ...extra };
}

// null when run directly
export function packageManagerAgent(): string | null {
  return process.env["npm_config_user_agent"] ?? null;
}

export function scriptArguments(): string[] {
  return process.argv.slice(2);
}
