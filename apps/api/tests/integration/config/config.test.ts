import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  apiPath,
  DURATION_LIMITS,
  EXCLUSIVE_TEMPLATE,
  FILE_LIMITS,
  NON_EXCLUSIVE_TEMPLATE,
} from "@group4/shared";
import type { ConfigDto, HealthDto } from "@group4/shared";
import { localPaths } from "../../../src/config/paths.ts";
import { readDbConfig } from "../../../src/scripts/lib/local-state.ts";
import { expectNoneOf } from "../../helpers/assertions.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import { ADMIN_ARBITRATOR, INDEPENDENT_ARBITRATOR } from "../../helpers/flows.ts";

describe("public configuration and health in local mode", () => {
  let app: TestApp;
  let visitor: TestUser;

  beforeAll(async () => {
    app = await startTestApp();
    visitor = TestUser.demo(app, "buyer1");
  });
  afterAll(async () => {
    await app.stop();
  });

  it("describes the deployment the browser needs, pointing the wallet at the loopback test node", async () => {
    const response = await visitor.request<ConfigDto>("GET", apiPath("config"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const config = response.body;
    const { manifest } = app.ctx;
    expect(config).toMatchObject({
      mode: "local",
      useDevWallet: false,
      deploymentId: manifest.deploymentId,
      chainId: 31337,
      rpcUrl: "http://127.0.0.1:8645",
      contractAddress: manifest.contractAddress,
      feeBps: manifest.feeBps,
      disputeDepositBps: manifest.disputeDepositBps,
      treasury: manifest.treasury,
      malwareScanner: "none",
    });
    expect(config.arbitrators.map((a) => [a.address, a.isTreasury])).toEqual([
      [ADMIN_ARBITRATOR, true],
      [INDEPENDENT_ARBITRATOR, false],
    ]);
    expect(config.arbitrators.every((a) => a.displayName.length > 0)).toBe(true);
    expect(config.licenceTemplates.exclusive.hash).toBe(EXCLUSIVE_TEMPLATE.hash);
    expect(config.licenceTemplates.nonExclusive.hash).toBe(NON_EXCLUSIVE_TEMPLATE.hash);
    expect(config.durationLimits).toEqual({ ...DURATION_LIMITS });
    expect(config.fileLimits.maxFinalFileBytes).toBe(FILE_LIMITS.defaultMaxFinalFileBytes);
    expect(config.fileLimits.maxEvidenceBytes).toBe(FILE_LIMITS.maxEvidenceBytes);
    expect(config.sync.halted).toBe(false);
  });

  it("holds no secret: no key, database credential, or local path", async () => {
    const response = await visitor.request<ConfigDto>("GET", apiPath("config"));
    const db = readDbConfig(app.config);
    const masterKey = readFileSync(localPaths(app.config).masterKey, "utf8").trim();
    const text = JSON.stringify(response.body);
    expectNoneOf(text, [
      masterKey,
      db?.password ?? "",
      app.config.localDir,
      app.config.repoRoot,
      "54429",
      "postgres",
    ]);
    expect(text).not.toMatch(/privateKey|password|secret|keyCheck|key_check/i);
  });

  it("reports health with every check passing, and sends the security headers", async () => {
    await app.sync();
    const response = await visitor.request<HealthDto>("GET", apiPath("health"));
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      live: true,
      ready: true,
      checks: { api: true, database: true, node: true, storage: true, indexer: true },
    });
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("connect-src 'self' http://127.0.0.1:8645 blob:");
    expect(response.headers.get("x-powered-by")).toBeNull();
  });
});
