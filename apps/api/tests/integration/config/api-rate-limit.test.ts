import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";

describe("API_RATE_LIMIT", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp({ API_RATE_LIMIT: "3" });
  });
  afterAll(async () => {
    await app.stop();
  });

  it("refuses an address's requests above the configured number per minute, and only that address's", async () => {
    const busy = TestUser.demo(app, "buyer1");
    const statuses: number[] = [];
    for (let i = 0; i < 4; i += 1) statuses.push((await busy.request("GET", apiPath("config"))).status);
    expect(statuses).toEqual([200, 200, 200, 429]);

    const other = TestUser.demo(app, "buyer2");
    expect((await other.request("GET", apiPath("config"))).status).toBe(200);
  });
});
