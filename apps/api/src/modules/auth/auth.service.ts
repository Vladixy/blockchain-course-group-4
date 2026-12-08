import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getAddress, verifyMessage } from "ethers";
import { APP_NAME, CHALLENGE_TTL_SECONDS, SESSION_TTL_SECONDS } from "@group4/shared";
import type { ChallengeDto, ChallengeRequest, SessionDto, VerifyRequest } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { withTransaction } from "../../db/client.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { ensureMember, findMember, isApprovedArbitrator } from "../profiles/profiles.service.ts";
import { legalIdentityOf } from "../profiles/profiles.serializer.ts";
import * as repo from "./auth.repository.ts";

const MAX_ATTEMPTS = 5;
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const randomToken = () => randomBytes(32).toString("base64url");

// EIP-4361, deployment id in request id field
function buildSiweMessage(
  ctx: AppContext,
  wallet: string,
  nonce: string,
  issuedAt: Date,
  expiresAt: Date,
): string {
  const origin = new URL(ctx.config.publicOrigin);
  return [
    `${origin.host} wants you to sign in with your Ethereum account:`,
    getAddress(wallet),
    "",
    `Sign in to ${APP_NAME}. This signature only logs you in; it never approves a payment or reuse rights.`,
    "",
    `URI: ${ctx.config.publicOrigin}`,
    "Version: 1",
    `Chain ID: ${ctx.config.chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt.toISOString()}`,
    `Expiration Time: ${expiresAt.toISOString()}`,
    `Request ID: ${ctx.manifest.deploymentId}`,
  ].join("\n");
}

export async function createChallenge(
  ctx: AppContext,
  input: ChallengeRequest,
): Promise<{ challenge: ChallengeDto; binding: string }> {
  ctx.sync.assertServing();
  if (input.chainId !== ctx.config.chainId) {
    throw errors.unprocessable(
      `Switch your wallet to chain ${ctx.config.chainId} to sign in`,
      "CHALLENGE_INVALID",
    );
  }
  const nonce = randomBytes(16).toString("hex");
  const binding = randomToken();
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + CHALLENGE_TTL_SECONDS * 1000);
  const message = buildSiweMessage(ctx, input.address, nonce, issuedAt, expiresAt);
  const id = randomUUID();
  await repo.insertChallenge(ctx.db, {
    id,
    deploymentId: ctx.manifest.deploymentId,
    wallet: input.address,
    nonceHash: sha256(nonce),
    message,
    bindingHash: sha256(binding),
    origin: ctx.config.publicOrigin,
    chainId: input.chainId,
    expiresAt,
  });
  return { challenge: { challengeId: id, message, expiresAt: expiresAt.toISOString() }, binding };
}

const invalid = (message: string) => errors.unprocessable(message, "CHALLENGE_INVALID");

// no account for an invalid signature
export async function verifyChallenge(
  ctx: AppContext,
  input: VerifyRequest,
  binding: string | null,
  previousToken: string | null,
): Promise<{ session: SessionDto; token: string }> {
  ctx.sync.assertServing();
  const challenge = await repo.findChallenge(ctx.db, input.challengeId);
  if (challenge === null) throw invalid("Unknown sign-in challenge; request a new one");
  if (challenge.deployment_id !== ctx.manifest.deploymentId)
    throw invalid("This challenge belongs to another deployment");
  if (challenge.consumed_at !== null) throw invalid("This challenge was already used");
  if (challenge.expires_at.getTime() <= Date.now())
    throw invalid("This challenge has expired; request a new one");
  if (challenge.attempts >= MAX_ATTEMPTS)
    throw invalid("Too many failed attempts; request a new challenge");
  if (challenge.origin !== ctx.config.publicOrigin || challenge.chain_id !== ctx.config.chainId) {
    throw invalid("This challenge was issued for a different origin or chain");
  }
  if (binding === null || sha256(binding) !== challenge.binding_hash) {
    throw invalid("This challenge was issued to a different browser");
  }
  if (input.message !== challenge.message)
    throw invalid("The signed message is not the one that was issued");

  let recovered: string;
  try {
    recovered = verifyMessage(input.message, input.signature).toLowerCase();
  } catch {
    recovered = "";
  }
  if (recovered !== challenge.wallet) {
    await repo.countFailedAttempt(ctx.db, challenge.id);
    throw errors.unprocessable("The signature does not belong to this wallet", "SIGNATURE_INVALID");
  }

  const token = randomToken();
  const csrfSecret = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await withTransaction(ctx.db, async (tx) => {
    if (!(await repo.consumeChallenge(tx, challenge.id, MAX_ATTEMPTS)))
      throw invalid("This challenge was already used");
    // rotate on every login
    if (previousToken !== null) await repo.revokeSessionByToken(tx, sha256(previousToken));
    const member = await ensureMember(ctx, tx, challenge.wallet);
    await repo.insertSession(tx, {
      id: randomUUID(),
      deploymentId: ctx.manifest.deploymentId,
      userId: member.id,
      wallet: challenge.wallet,
      tokenHash: sha256(token),
      csrfSecret,
      expiresAt,
    });
  });

  const auth = await resolveSession(ctx, token);
  if (auth === null) throw new Error("Session missing after creation");
  return { session: await describeSession(ctx, auth), token };
}

export async function resolveSession(ctx: AppContext, token: string): Promise<AuthContext | null> {
  const row = await repo.findLiveSession(ctx.db, ctx.manifest.deploymentId, sha256(token));
  if (row === null) return null;
  return {
    sessionId: row.id,
    userId: row.user_id,
    wallet: row.wallet,
    csrfSecret: row.csrf_secret,
    isModerator: row.is_moderator,
    expiresAt: row.expires_at,
  };
}

export async function describeSession(ctx: AppContext, auth: AuthContext): Promise<SessionDto> {
  const member = await findMember(ctx, auth.wallet);
  if (member === null) throw errors.unauthenticated();
  return {
    user: {
      id: auth.userId,
      wallet: auth.wallet,
      displayName: member.display_name,
      isModerator: auth.isModerator,
      isArbitrator: isApprovedArbitrator(ctx, auth.wallet),
      isTreasury: auth.wallet === ctx.manifest.treasury,
      hasLegalIdentity: legalIdentityOf(member) !== null,
    },
    deploymentId: ctx.manifest.deploymentId,
    csrfToken: auth.csrfSecret,
    expiresAt: auth.expiresAt.toISOString(),
  };
}

export async function logout(ctx: AppContext, token: string | null): Promise<void> {
  if (token !== null) await repo.revokeSessionByToken(ctx.db, sha256(token));
}
