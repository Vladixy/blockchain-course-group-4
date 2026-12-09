import { appendFile, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import type { RequestHandler } from "express";
import type { AppContext } from "../../context.ts";
import { localPaths } from "../../config/paths.ts";
import { clientAddress } from "./rate-limit.ts";
import { optionalAuth } from "./request-context.ts";

export const ACCESS_LOG_NAME = "access.log";
const ROTATE_BYTES = 20 * 1024 * 1024;
const MAX_FIELD = 200;

// one json line per request; no body, query, or cookies
export interface AccessLogEntry {
  t: string;
  via: "tunnel" | "local";
  ip: string;
  country: string | null;
  method: string;
  path: string;
  status: number;
  ms: number;
  aborted: boolean;
  wallet: string | null;
  ua: string | null;
}

export function accessLogPath(ctx: AppContext): string {
  return join(localPaths(ctx.config).logs, ACCESS_LOG_NAME);
}

function clip(value: string | undefined): string | null {
  if (value === undefined || value === "") return null;
  return value.length > MAX_FIELD ? `${value.slice(0, MAX_FIELD)}…` : value;
}

// keeps one older file
function rotateIfLarge(file: string): void {
  try {
    if (statSync(file).size > ROTATE_BYTES) renameSync(file, `${file}.1`);
  } catch {
    // no file yet
  }
}

// serialised appends: line order kept, no file handle held open
function lineWriter(file: string): (line: string) => void {
  let pending: string[] = [];
  let writing = false;
  const flush = () => {
    if (writing || pending.length === 0) return;
    writing = true;
    const chunk = pending.join("");
    pending = [];
    appendFile(file, chunk, (error) => {
      if (error !== null) console.warn(`access log: ${error.message}`);
      writing = false;
      flush();
    });
  };
  return (line) => {
    pending.push(line);
    flush();
  };
}

export function accessLog(ctx: AppContext): RequestHandler {
  const file = accessLogPath(ctx);
  mkdirSync(localPaths(ctx.config).logs, { recursive: true });
  rotateIfLarge(file);
  const write = lineWriter(file);
  const tunnelHeader = ctx.mode.clientAddressHeader;

  return (req, res, next) => {
    const started = process.hrtime.bigint();
    // read now: mounted routers strip their prefix from req.path
    const path = clip(req.path) ?? "/";
    res.once("close", () => {
      const entry: AccessLogEntry = {
        t: new Date().toISOString(),
        via: tunnelHeader !== null && req.get(tunnelHeader) !== undefined ? "tunnel" : "local",
        ip: clientAddress(req, ctx.mode),
        country: clip(req.get("cf-ipcountry")),
        method: req.method,
        path,
        status: res.statusCode,
        ms: Number((process.hrtime.bigint() - started) / 1_000_000n),
        aborted: !res.writableFinished,
        wallet: optionalAuth(res)?.wallet ?? null,
        ua: clip(req.get("user-agent")),
      };
      write(`${JSON.stringify(entry)}\n`);
    });
    next();
  };
}
