import type { Db } from "../../db/client.ts";
import { one } from "../../db/client.ts";

export interface ChallengeRow {
  id: string;
  deployment_id: string;
  wallet: string;
  message: string;
  binding_hash: string;
  origin: string;
  chain_id: number;
  attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
}

export async function insertChallenge(
  db: Db,
  row: {
    id: string;
    deploymentId: string;
    wallet: string;
    nonceHash: string;
    message: string;
    bindingHash: string;
    origin: string;
    chainId: number;
    expiresAt: Date;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO auth_challenges (id, deployment_id, wallet, nonce_hash, message, binding_hash, origin, chain_id, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      row.id,
      row.deploymentId,
      row.wallet,
      row.nonceHash,
      row.message,
      row.bindingHash,
      row.origin,
      row.chainId,
      row.expiresAt,
    ],
  );
}

export function findChallenge(db: Db, id: string): Promise<ChallengeRow | null> {
  return one<ChallengeRow>(db, "SELECT * FROM auth_challenges WHERE id = $1", [id]);
}

export async function countFailedAttempt(db: Db, id: string): Promise<void> {
  await db.query("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = $1", [id]);
}

// false on replay, expiry or too many attempts
export async function consumeChallenge(db: Db, id: string, maxAttempts: number): Promise<boolean> {
  const result = await db.query(
    `UPDATE auth_challenges SET consumed_at = now()
     WHERE id = $1 AND consumed_at IS NULL AND expires_at > now() AND attempts < $2`,
    [id, maxAttempts],
  );
  return result.rowCount === 1;
}

export interface SessionRow {
  id: string;
  user_id: string;
  wallet: string;
  csrf_secret: string;
  expires_at: Date;
  is_moderator: boolean;
}

export async function insertSession(
  db: Db,
  row: {
    id: string;
    deploymentId: string;
    userId: string;
    wallet: string;
    tokenHash: string;
    csrfSecret: string;
    expiresAt: Date;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO sessions (id, deployment_id, user_id, wallet, token_hash, csrf_secret, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      row.id,
      row.deploymentId,
      row.userId,
      row.wallet,
      row.tokenHash,
      row.csrfSecret,
      row.expiresAt,
    ],
  );
}

// active deployment, unexpired, not revoked
export function findLiveSession(
  db: Db,
  deploymentId: string,
  tokenHash: string,
): Promise<SessionRow | null> {
  return one<SessionRow>(
    db,
    `SELECT s.id, s.user_id, s.wallet, s.csrf_secret, s.expires_at, u.is_moderator
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $2 AND s.deployment_id = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`,
    [deploymentId, tokenHash],
  );
}

export async function revokeSessionByToken(db: Db, tokenHash: string): Promise<void> {
  await db.query(
    "UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL",
    [tokenHash],
  );
}
