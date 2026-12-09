import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, loadEnvFile } from "../config/env.ts";
import { localPaths } from "../config/paths.ts";
import { ACCESS_LOG_NAME } from "../http/middleware/access-log.ts";
import type { AccessLogEntry } from "../http/middleware/access-log.ts";
import { heading, runScript, step } from "./lib/console.ts";

interface Visitor {
  ip: string;
  countries: Set<string>;
  first: string;
  last: string;
  requests: number;
  wallets: Set<string>;
  agents: Set<string>;
  // pages asked for; unknown ones get the app's index page, so status does not reveal probes
  pages: Map<string, number>;
}

const SHOWN_PATHS = 8;
// api calls, wallet rpc, and build files: everything else is a page
const NOT_A_PAGE = /^\/(api\/|rpc$|assets\/|favicon\.svg$)/;

function readEntries(file: string): AccessLogEntry[] {
  if (!existsSync(file)) return [];
  const entries: AccessLogEntry[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (line.trim() === "") continue;
    try {
      entries.push(JSON.parse(line) as AccessLogEntry);
    } catch {
      // torn last line after a crash
    }
  }
  return entries;
}

export function summarise(entries: readonly AccessLogEntry[], includeLocal: boolean): Visitor[] {
  const visitors = new Map<string, Visitor>();
  for (const entry of entries) {
    if (!includeLocal && entry.via !== "tunnel") continue;
    let visitor = visitors.get(entry.ip);
    if (visitor === undefined) {
      visitor = {
        ip: entry.ip,
        countries: new Set(),
        first: entry.t,
        last: entry.t,
        requests: 0,
        wallets: new Set(),
        agents: new Set(),
        pages: new Map(),
      };
      visitors.set(entry.ip, visitor);
    }
    visitor.requests += 1;
    if (entry.t < visitor.first) visitor.first = entry.t;
    if (entry.t > visitor.last) visitor.last = entry.t;
    if (entry.country !== null) visitor.countries.add(entry.country);
    if (entry.wallet !== null) visitor.wallets.add(entry.wallet);
    if (entry.ua !== null) visitor.agents.add(entry.ua);
    if (!NOT_A_PAGE.test(entry.path)) {
      visitor.pages.set(entry.path, (visitor.pages.get(entry.path) ?? 0) + 1);
    }
  }
  return [...visitors.values()].sort((a, b) => a.first.localeCompare(b.first));
}

async function main(): Promise<void> {
  loadEnvFile();
  const config = loadConfig();
  const includeLocal = process.argv.includes("--all");
  const logs = localPaths(config).logs;
  const file = join(logs, ACCESS_LOG_NAME);
  const entries = [...readEntries(`${file}.1`), ...readEntries(file)];

  heading(`visitors in ${file}${includeLocal ? "" : " (through the tunnel only; --all adds local ones)"}`);
  if (entries.length === 0) {
    step("the log is empty: no request has reached the server since logging started");
    return;
  }
  step(`${entries.length} requests from ${entries[0]?.t ?? "?"} to ${entries.at(-1)?.t ?? "?"}`);

  const visitors = summarise(entries, includeLocal);
  if (visitors.length === 0) {
    step("no request came through the tunnel");
    return;
  }
  for (const visitor of visitors) {
    const countries = visitor.countries.size > 0 ? ` (${[...visitor.countries].join(", ")})` : "";
    console.log(
      `\n  ${visitor.ip}${countries}: ${visitor.requests} requests, ${visitor.first} → ${visitor.last}`
    );
    if (visitor.wallets.size > 0) console.log(`    signed in as ${[...visitor.wallets].join(", ")}`);
    for (const agent of visitor.agents) console.log(`    browser: ${agent}`);
    const pages = [...visitor.pages.entries()].sort((a, b) => b[1] - a[1]);
    if (pages.length > 0) {
      const shown = pages.slice(0, SHOWN_PATHS).map(([path, count]) => `${path} ×${count}`);
      const more = pages.length > SHOWN_PATHS ? `, and ${pages.length - SHOWN_PATHS} more` : "";
      console.log(`    pages: ${shown.join(", ")}${more}`);
    }
  }
  console.log(
    "\n  Your team shows up with the wallets it signed in with. An address that never signs in and opens pages like" +
      "\n  /.env, /wp-login.php or /.git/config is an automated scanner. It gets the start page (status 200):\n  none of those files exist on the server."
  );
}

if (import.meta.main) runScript(main);
