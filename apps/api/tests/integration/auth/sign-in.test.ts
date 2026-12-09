import { Wallet } from "ethers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath } from "@group4/shared";
import type { ChallengeDto, SessionDto } from "@group4/shared";
import { expectError } from "../../helpers/assertions.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";

const CHALLENGE_COOKIE = "g4_challenge";
const SESSION_COOKIE = "g4_session";

/** Ask for a challenge as the login page does, without signing it yet. */
async function challengeFor(
  user: TestUser,
  chainId = user.app.ctx.manifest.chainId,
): Promise<ChallengeDto> {
  return user.call<ChallengeDto>(
    "POST",
    "authChallenges",
    {},
    { body: { address: user.address, chainId }, expect: 201 },
  );
}

function verify(
  user: TestUser,
  body: { challengeId: string; message: string; signature: string },
  origin?: string | null,
) {
  return user.request<SessionDto>("POST", apiPath("authVerify"), {
    body,
    ...(origin === undefined ? {} : { origin }),
  });
}

describe("Sign-In with Ethereum", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  it("signs in with a fresh challenge and reports the session", async () => {
    const buyer = TestUser.demo(app, "buyer1");
    const challenge = await challengeFor(buyer);
    expect(challenge.message).toContain(`Chain ID: ${app.ctx.manifest.chainId}`);
    expect(challenge.message).toContain(`Request ID: ${app.ctx.manifest.deploymentId}`);
    expect(challenge.message).toContain(`URI: ${app.origin}`);
    expect(buyer.cookie(CHALLENGE_COOKIE)).toBeDefined();

    const signature = await buyer.wallet.signMessage(challenge.message);
    const response = await verify(buyer, {
      challengeId: challenge.challengeId,
      message: challenge.message,
      signature,
    });
    expect(response.status).toBe(200);
    expect(response.body.user.wallet).toBe(buyer.address);
    expect(response.body.deploymentId).toBe(app.ctx.manifest.deploymentId);
    const cookieLine =
      response.headers.getSetCookie().find((line) => line.startsWith(`${SESSION_COOKIE}=`)) ?? "";
    expect(cookieLine).toMatch(/HttpOnly/);
    expect(cookieLine).toMatch(/SameSite=Lax/);
    // Local mode serves plain http on localhost, so the cookie is not marked Secure there.
    expect(cookieLine).not.toMatch(/Secure/);
    // The temporary challenge binding is cleared once used.
    expect(buyer.cookie(CHALLENGE_COOKIE)).toBeUndefined();

    buyer.session = response.body;
    const session = await buyer.get<SessionDto>("authSession");
    expect(session.user.wallet).toBe(buyer.address);
    expect(session.csrfToken).toBe(response.body.csrfToken);
    expect(JSON.stringify(session)).not.toMatch(/privateKey|private_key/i);
  });

  it("rejects a replayed challenge", async () => {
    const buyer = TestUser.demo(app, "buyer1");
    const challenge = await challengeFor(buyer);
    const binding = buyer.cookie(CHALLENGE_COOKIE) ?? null;
    const signature = await buyer.wallet.signMessage(challenge.message);
    const body = { challengeId: challenge.challengeId, message: challenge.message, signature };
    expect((await verify(buyer, body)).status).toBe(200);

    // The same browser sends the very same signed challenge again, binding cookie included.
    buyer.setCookie(CHALLENGE_COOKIE, binding);
    const replay = await verify(buyer, body);
    expectError(replay, 422, "CHALLENGE_INVALID");
    expect(replay.error?.message).toMatch(/already used/);
  });

  it("rejects an expired challenge", async () => {
    const buyer = TestUser.demo(app, "buyer2");
    const challenge = await challengeFor(buyer);
    await app.ctx.db.query(
      "UPDATE auth_challenges SET expires_at = now() - interval '1 second' WHERE id = $1",
      [challenge.challengeId],
    );
    const signature = await buyer.wallet.signMessage(challenge.message);
    const response = await verify(buyer, {
      challengeId: challenge.challengeId,
      message: challenge.message,
      signature,
    });
    expectError(response, 422, "CHALLENGE_INVALID");
    expect(response.error?.message).toMatch(/expired/);
  });

  it("rejects a challenge request for another chain ID", async () => {
    const buyer = TestUser.demo(app, "buyer1");
    const response = await buyer.request("POST", apiPath("authChallenges"), {
      body: { address: buyer.address, chainId: 1 },
    });
    expectError(response, 422, "CHALLENGE_INVALID");
  });

  it("rejects challenge and verification requests from another origin or with no origin", async () => {
    const buyer = TestUser.demo(app, "buyer1");
    for (const origin of ["http://evil.example", null]) {
      const response = await buyer.request("POST", apiPath("authChallenges"), {
        body: { address: buyer.address, chainId: app.ctx.manifest.chainId },
        origin,
      });
      expectError(response, 403, "ORIGIN_NOT_ALLOWED");
    }
    const challenge = await challengeFor(buyer);
    const signature = await buyer.wallet.signMessage(challenge.message);
    const body = { challengeId: challenge.challengeId, message: challenge.message, signature };
    expectError(await verify(buyer, body, "http://evil.example"), 403, "ORIGIN_NOT_ALLOWED");
    // The rejected attempt did not consume the challenge: the real page can still finish.
    expect((await verify(buyer, body)).status).toBe(200);
  });

  it("binds a challenge to the browser cookie it was issued to", async () => {
    const buyer = TestUser.demo(app, "buyer1");
    const challenge = await challengeFor(buyer);
    const signature = await buyer.wallet.signMessage(challenge.message);
    const body = { challengeId: challenge.challengeId, message: challenge.message, signature };

    // Another browser profile holding a signature for the same wallet, with no binding cookie.
    const otherBrowser = TestUser.demo(app, "buyer1");
    expectError(await verify(otherBrowser, body), 422, "CHALLENGE_INVALID");
    // ... or with a binding cookie of its own, issued for another challenge.
    await challengeFor(otherBrowser);
    const wrongBinding = await verify(otherBrowser, body);
    expectError(wrongBinding, 422, "CHALLENGE_INVALID");
    expect(wrongBinding.error?.message).toMatch(/different browser/);

    expect((await verify(buyer, body)).status).toBe(200);
  });

  it("rejects an edited message and a signature by another wallet, and creates no account", async () => {
    const stranger = new TestUser(app, Wallet.createRandom().privateKey);
    const challenge = await challengeFor(stranger);
    const edited = challenge.message.replace("Version: 1", "Version: 2");
    const editedSignature = await stranger.wallet.signMessage(edited);
    expectError(
      await verify(stranger, {
        challengeId: challenge.challengeId,
        message: edited,
        signature: editedSignature,
      }),
      422,
      "CHALLENGE_INVALID",
    );

    const impostor = Wallet.createRandom();
    const signature = await impostor.signMessage(challenge.message);
    expectError(
      await verify(stranger, {
        challengeId: challenge.challengeId,
        message: challenge.message,
        signature,
      }),
      422,
      "SIGNATURE_INVALID",
    );
    // No member row was created for the wallet that never proved control.
    const profile = await stranger.request(
      "GET",
      apiPath("profile", { address: stranger.address }),
    );
    expectError(profile, 404);
  });

  it("locks a challenge after five failed signatures", async () => {
    const stranger = new TestUser(app, Wallet.createRandom().privateKey);
    const challenge = await challengeFor(stranger);
    const impostor = Wallet.createRandom();
    const bad = await impostor.signMessage(challenge.message);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expectError(
        await verify(stranger, {
          challengeId: challenge.challengeId,
          message: challenge.message,
          signature: bad,
        }),
        422,
        "SIGNATURE_INVALID",
      );
    }
    const good = await stranger.wallet.signMessage(challenge.message);
    const locked = await verify(stranger, {
      challengeId: challenge.challengeId,
      message: challenge.message,
      signature: good,
    });
    expectError(locked, 422, "CHALLENGE_INVALID");
    expect(locked.error?.message).toMatch(/Too many failed attempts/);
  });
});

describe("sessions, CSRF, and the deployment header", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  it("answers 401 to private reads and writes without a session", async () => {
    const visitor = TestUser.demo(app, "buyer1");
    expectError(await visitor.request("GET", apiPath("orders")), 401, "UNAUTHENTICATED");
    expectError(await visitor.request("GET", apiPath("authSession")), 401, "UNAUTHENTICATED");
    expectError(
      await visitor.request("PATCH", apiPath("myProfile"), {
        body: { displayName: "Nobody", bio: "" },
      }),
      401,
      "UNAUTHENTICATED",
    );
  });

  it("rejects a missing or wrong deployment header on private reads and writes", async () => {
    const buyer = TestUser.demo(app, "buyer1");
    await buyer.login();
    const otherDeployment = `0x${"ab".repeat(32)}`;

    expectError(
      await buyer.request("GET", apiPath("orders"), { omit: ["deployment"] }),
      409,
      "DEPLOYMENT_MISMATCH",
    );
    expectError(
      await buyer.request("GET", apiPath("myLegalIdentity"), {
        headers: { "x-deployment-id": otherDeployment },
      }),
      409,
      "DEPLOYMENT_MISMATCH",
    );
    const write = { displayName: "Ilze Buyer", bio: "Collects illustrations." };
    expectError(
      await buyer.request("PATCH", apiPath("myProfile"), { body: write, omit: ["deployment"] }),
      409,
      "DEPLOYMENT_MISMATCH",
    );
    expectError(
      await buyer.request("PATCH", apiPath("myProfile"), {
        body: write,
        headers: { "x-deployment-id": otherDeployment },
      }),
      409,
      "DEPLOYMENT_MISMATCH",
    );
    // With the right header the same requests pass.
    expect((await buyer.request("GET", apiPath("orders"))).status).toBe(200);
  });

  it("rejects an authenticated write with a missing or forged CSRF token", async () => {
    const buyer = TestUser.demo(app, "buyer2");
    await buyer.login();
    const body = { displayName: "Buyer Two", bio: "Buys products." };
    expectError(
      await buyer.request("PATCH", apiPath("myProfile"), { body, omit: ["csrf"] }),
      403,
      "CSRF_INVALID",
    );
    expectError(
      await buyer.request("PATCH", apiPath("myProfile"), {
        body,
        headers: { "x-csrf-token": "forged-token-value" },
      }),
      403,
      "CSRF_INVALID",
    );
    // Another member's valid token does not work with this session either.
    const other = TestUser.demo(app, "buyer1");
    const otherSession = await other.login();
    expectError(
      await buyer.request("PATCH", apiPath("myProfile"), {
        body,
        headers: { "x-csrf-token": otherSession.csrfToken },
      }),
      403,
      "CSRF_INVALID",
    );
  });

  it("ends the session on logout", async () => {
    const buyer = TestUser.demo(app, "buyer1");
    await buyer.login();
    const token = buyer.cookie(SESSION_COOKIE) ?? null;
    expect(token).not.toBeNull();
    const response = await buyer.request("POST", apiPath("authLogout"));
    expect(response.status).toBe(204);
    expect(buyer.cookie(SESSION_COOKIE)).toBeUndefined();

    // A copy of the old cookie no longer opens anything.
    buyer.setCookie(SESSION_COOKIE, token);
    expectError(await buyer.request("GET", apiPath("authSession")), 401);
    expectError(await buyer.request("GET", apiPath("orders")), 401);
  });

  it("rejects a session past its absolute expiry", async () => {
    const buyer = TestUser.demo(app, "buyer2");
    const session = await buyer.login();
    expect((await buyer.request("GET", apiPath("authSession"))).status).toBe(200);
    await app.ctx.db.query(
      "UPDATE sessions SET expires_at = now() - interval '1 second' WHERE wallet = $1 AND csrf_secret = $2",
      [buyer.address, session.csrfToken],
    );
    expectError(await buyer.request("GET", apiPath("authSession")), 401);
    expectError(await buyer.request("GET", apiPath("orders")), 401);
  });

  it("ends the first wallet's session when the same browser signs in with another wallet", async () => {
    const first = TestUser.demo(app, "buyer1");
    const firstSession = await first.login();
    const firstToken = first.cookie(SESSION_COOKIE) ?? null;

    // The same browser profile (same cookie jar) switches MetaMask to another account.
    const second = TestUser.demo(app, "buyer2");
    second.setCookie(SESSION_COOKIE, firstToken);
    const secondSession = await second.login();
    expect(secondSession.user.wallet).toBe(second.address);
    expect(secondSession.csrfToken).not.toBe(firstSession.csrfToken);
    expect(second.cookie(SESSION_COOKIE)).not.toBe(firstToken);

    expectError(await first.request("GET", apiPath("authSession")), 401);
    const current = await second.get<SessionDto>("authSession");
    expect(current.user.wallet).toBe(second.address);
  });

  it("rotates the session and CSRF token on every login", async () => {
    const buyer = TestUser.demo(app, "buyer1");
    const before = await buyer.login();
    const oldToken = buyer.cookie(SESSION_COOKIE) ?? null;
    const after = await buyer.login();
    expect(after.csrfToken).not.toBe(before.csrfToken);
    const stale = TestUser.demo(app, "buyer1");
    stale.setCookie(SESSION_COOKIE, oldToken);
    expectError(await stale.request("GET", apiPath("authSession")), 401);
  });
});

describe("origin configuration and attempt limits", () => {
  it("fails every login when PUBLIC_ORIGIN does not match the page's origin", async () => {
    const usual = await startTestApp();
    const misconfigured = await startTestApp({ PUBLIC_ORIGIN: "http://localhost:9999" });
    try {
      const buyer = TestUser.demo(misconfigured, "buyer1");
      // The browser still sits on the usual origin, which the server no longer accepts.
      const response = await buyer.request("POST", apiPath("authChallenges"), {
        body: { address: buyer.address, chainId: misconfigured.ctx.manifest.chainId },
        origin: usual.origin,
      });
      expectError(response, 403, "ORIGIN_NOT_ALLOWED");

      // A challenge issued for the configured origin cannot be completed from the usual one either.
      const challenge = await buyer.call<ChallengeDto>(
        "POST",
        "authChallenges",
        {},
        {
          body: { address: buyer.address, chainId: misconfigured.ctx.manifest.chainId },
          expect: 201,
        },
      );
      expect(challenge.message).toContain("URI: http://localhost:9999");
      const signature = await buyer.wallet.signMessage(challenge.message);
      expectError(
        await verify(
          buyer,
          { challengeId: challenge.challengeId, message: challenge.message, signature },
          usual.origin,
        ),
        403,
        "ORIGIN_NOT_ALLOWED",
      );
      // That challenge, signed for the other origin, does not open a session on the correctly configured app.
      const viaUsual = TestUser.demo(usual, "buyer1");
      viaUsual.setCookie(CHALLENGE_COOKIE, buyer.cookie(CHALLENGE_COOKIE) ?? null);
      const crossed = await verify(viaUsual, {
        challengeId: challenge.challengeId,
        message: challenge.message,
        signature,
      });
      expectError(crossed, 422, "CHALLENGE_INVALID");
    } finally {
      await misconfigured.stop();
      await usual.stop();
    }
  });

  it("limits sign-in attempts per client address", async () => {
    const limited = await startTestApp();
    try {
      const buyer = TestUser.demo(limited, "buyer2");
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 32; attempt += 1) {
        const response = await buyer.request("POST", apiPath("authChallenges"), {
          body: { address: buyer.address, chainId: limited.ctx.manifest.chainId },
        });
        statuses.push(response.status);
        if (response.status === 429) {
          expect(response.error?.code).toBe("RATE_LIMITED");
          break;
        }
      }
      expect(statuses.filter((status) => status === 201).length).toBe(30);
      expect(statuses.at(-1)).toBe(429);
    } finally {
      await limited.stop();
    }
  });
});
