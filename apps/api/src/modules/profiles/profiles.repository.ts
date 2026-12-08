import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";

export interface UserProfileRow {
  id: string;
  wallet: string;
  is_moderator: boolean;
  display_name: string;
  bio: string;
  legal_name: string | null;
  country: string | null;
  contact_email: string | null;
}

const SELECT = `SELECT u.id, u.wallet, u.is_moderator, p.display_name, p.bio, p.legal_name, p.country, p.contact_email
                FROM users u JOIN profiles p ON p.user_id = u.id`;

export function findByWallet(
  db: Db,
  deploymentId: string,
  wallet: string,
): Promise<UserProfileRow | null> {
  return one<UserProfileRow>(db, `${SELECT} WHERE u.deployment_id = $1 AND u.wallet = $2`, [
    deploymentId,
    wallet,
  ]);
}

export function findByWallets(
  db: Db,
  deploymentId: string,
  wallets: string[],
): Promise<UserProfileRow[]> {
  return many<UserProfileRow>(
    db,
    `${SELECT} WHERE u.deployment_id = $1 AND u.wallet = ANY($2::text[])`,
    [deploymentId, wallets],
  );
}

// safe under concurrent logins
export async function ensureUser(
  db: Db,
  deploymentId: string,
  id: string,
  wallet: string,
  displayName: string,
  isModerator: boolean,
): Promise<void> {
  const inserted = await db.query<{ id: string }>(
    `INSERT INTO users (id, deployment_id, wallet, is_moderator) VALUES ($1, $2, $3, $4)
     ON CONFLICT (deployment_id, wallet) DO NOTHING RETURNING id`,
    [id, deploymentId, wallet, isModerator],
  );
  const created = inserted.rows[0];
  if (created !== undefined) {
    await db.query("INSERT INTO profiles (user_id, display_name) VALUES ($1, $2)", [
      created.id,
      displayName,
    ]);
  }
}

export async function updatePublicProfile(
  db: Db,
  userId: string,
  displayName: string,
  bio: string,
): Promise<void> {
  await db.query(
    "UPDATE profiles SET display_name = $2, bio = $3, updated_at = now() WHERE user_id = $1",
    [userId, displayName, bio],
  );
}

export async function updateLegalIdentity(
  db: Db,
  userId: string,
  identity: { legalName: string; country: string; contactEmail: string },
): Promise<void> {
  await db.query(
    "UPDATE profiles SET legal_name = $2, country = $3, contact_email = $4, updated_at = now() WHERE user_id = $1",
    [userId, identity.legalName, identity.country, identity.contactEmail],
  );
}
