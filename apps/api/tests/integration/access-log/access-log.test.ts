import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accessLogPath } from "../../../src/http/middleware/access-log.ts";
import type { AccessLogEntry } from "../../../src/http/middleware/access-log.ts";
import { summarise } from "../../../src/scripts/visitors.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";

// appends are asynchronous
async function entriesFor(app: TestApp, marker: string): Promise<AccessLogEntry[]> {
  const file = accessLogPath(app.ctx);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (existsSync(file)) {
      const found = readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => line.includes(marker))
        .map((line) => JSON.parse(line) as AccessLogEntry);
      if (found.length > 0) return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return [];
}

describe("the access log in deployed mode", () => {
  let app: TestApp;
  let visitor: TestUser;

  beforeAll(async () => {
    app = await startTestApp({
      APP_DEPLOYED: "true",
      PUBLIC_ORIGIN: "https://demo.example.test",
      CHAIN_ID: "31337",
    });
    visitor = TestUser.demo(app, "buyer1");
  });
  afterAll(async () => {
    await app.stop();
  });

  it("records a tunnelled request with Cloudflare's client address and country", async () => {
    const marker = `probe-${randomUUID()}`;
    await visitor.request("GET", `/${marker}/.env`, {
      query: { token: "do-not-log" },
      headers: { "cf-connecting-ip": "203.0.113.7", "cf-ipcountry": "NL", "user-agent": "scanner/1.0" },
    });
    const [entry] = await entriesFor(app, marker);
    expect(entry).toMatchObject({
      via: "tunnel",
      ip: "203.0.113.7",
      country: "NL",
      method: "GET",
      path: `/${marker}/.env`,
      aborted: false,
      wallet: null,
      ua: "scanner/1.0",
    });
    expect(JSON.stringify(entry)).not.toContain("do-not-log");
  });

  it("marks a request without Cloudflare's header as local", async () => {
    const marker = `local-${randomUUID()}`;
    await visitor.request("GET", `/${marker}`);
    const [entry] = await entriesFor(app, marker);
    expect(entry?.via).toBe("local");
    expect(entry?.country).toBeNull();
  });

  it("records an API request with its full path, not the router-relative one", async () => {
    const marker = `api-${randomUUID()}`;
    await visitor.request("GET", `/api/v1/${marker}`);
    const [entry] = await entriesFor(app, marker);
    expect(entry?.path).toBe(`/api/v1/${marker}`);
    expect(entry?.status).toBe(404);
  });
});

describe("the visitors summary", () => {
  const entry = (over: Partial<AccessLogEntry>): AccessLogEntry => ({
    t: "2026-12-08T10:00:00.000Z",
    via: "tunnel",
    ip: "203.0.113.7",
    country: "NL",
    method: "GET",
    path: "/",
    status: 200,
    ms: 1,
    aborted: false,
    wallet: null,
    ua: "browser",
    ...over,
  });

  it("groups tunnelled requests by address and counts the pages each one asked for", () => {
    const visitors = summarise(
      [
        entry({ path: "/.env", t: "2026-12-08T10:00:02.000Z" }),
        entry({ path: "/.env" }),
        entry({ path: "/api/v1/config" }),
        entry({ path: "/assets/index.js" }),
        entry({ ip: "198.51.100.2", wallet: "0xabc", country: "LV", t: "2026-12-08T09:00:00.000Z" }),
        entry({ via: "local", ip: "127.0.0.1", country: null }),
      ],
      false
    );
    expect(visitors.map((v) => v.ip)).toEqual(["198.51.100.2", "203.0.113.7"]);
    const scanner = visitors[1];
    expect(scanner?.requests).toBe(4);
    expect([...(scanner?.pages ?? [])]).toEqual([["/.env", 2]]);
    expect(scanner?.last).toBe("2026-12-08T10:00:02.000Z");
    expect([...(visitors[0]?.wallets ?? [])]).toEqual(["0xabc"]);
  });

  it("includes local requests on request", () => {
    expect(summarise([entry({ via: "local", ip: "127.0.0.1" })], true)).toHaveLength(1);
  });
});
