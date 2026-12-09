import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import type { LegalIdentityDto, ProfileDto, SessionDto } from "@group4/shared";
import { DEMO_ACCOUNTS } from "@group4/shared/demo-accounts";
import { expectError, expectNoneOf } from "../../helpers/assertions.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";
import { freshMember, uniqueIdentity } from "../../helpers/members.ts";

describe("profiles and declared legal identity", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  it("keeps the declared identity private to its owner", async () => {
    const { user, identity } = await freshMember(app, { displayName: "Private Person" });
    if (identity === null) throw new Error("identity expected");
    const own = await user.get<LegalIdentityDto>("myLegalIdentity");
    expect(own.identity).toEqual(identity);

    // The public profile, read by a visitor and by another member, carries none of it.
    const visitor = TestUser.demo(app, "buyer2");
    const publicView = await visitor.request<ProfileDto>(
      "GET",
      apiPath("profile", { address: user.address }),
    );
    expect(publicView.status).toBe(200);
    expect(publicView.body.displayName).toBe("Private Person");
    expect(Object.keys(publicView.body).sort()).toEqual([
      "bio",
      "displayName",
      "isArbitrator",
      "reviewSummary",
      "wallet",
    ]);
    expectNoneOf(publicView.body, [identity.legalName, identity.country, identity.contactEmail]);

    const member = TestUser.demo(app, "buyer1");
    await member.login();
    const asMember = await member.get<ProfileDto>("profile", { address: user.address });
    expectNoneOf(asMember, [identity.legalName, identity.country, identity.contactEmail]);
  });

  it("never shows the seeded demo identities on public profiles", async () => {
    const visitor = TestUser.demo(app, "buyer1");
    for (const account of DEMO_ACCOUNTS) {
      const response = await visitor.request<ProfileDto>(
        "GET",
        apiPath("profile", { address: account.address.toLowerCase() }),
      );
      expect(response.status).toBe(200);
      const { legalName, country, contactEmail } = account.legalIdentity;
      expectNoneOf(response.body, ["legalName", "contactEmail", legalName, country, contactEmail]);
    }
  });

  it("reports whether a legal identity is declared in the session, and updates it", async () => {
    const { user } = await freshMember(app, { identity: null });
    expect((await user.get<LegalIdentityDto>("myLegalIdentity")).identity).toBeNull();
    expect((await user.get<SessionDto>("authSession")).user.hasLegalIdentity).toBe(false);

    const identity = uniqueIdentity("Later");
    await user.call("PUT", "myLegalIdentity", {}, { body: identity });
    expect((await user.get<LegalIdentityDto>("myLegalIdentity")).identity).toEqual(identity);
    expect((await user.get<SessionDto>("authSession")).user.hasLegalIdentity).toBe(true);
  });

  it("validates profile and identity input", async () => {
    const { user } = await freshMember(app);
    expectError(
      await user.request("PATCH", apiPath("myProfile"), {
        body: { displayName: "x".repeat(61), bio: "" },
      }),
      422,
      "VALIDATION_FAILED",
    );
    expectError(
      await user.request("PATCH", apiPath("myProfile"), {
        body: { displayName: "Bell\u0007", bio: "" },
      }),
      422,
      "VALIDATION_FAILED",
    );
    expectError(
      await user.request("PUT", apiPath("myLegalIdentity"), {
        body: { legalName: "Jane Doe", country: "Latvia", contactEmail: "not-an-email" },
      }),
      422,
      "VALIDATION_FAILED",
    );
  });

  it("serves a profile only for known members, with a validated address", async () => {
    const visitor = TestUser.demo(app, "buyer1");
    expectError(
      await visitor.request("GET", apiPath("profile", { address: `0x${"12".repeat(20)}` })),
      404,
    );
    expectError(
      await visitor.request("GET", apiPath("profile", { address: "not-an-address" })),
      400,
    );
  });
});
