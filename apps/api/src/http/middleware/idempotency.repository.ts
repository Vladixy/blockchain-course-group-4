import type { Db } from "../../db/client.ts";
import { one } from "../../db/client.ts";

export interface KeyScope {
  deploymentId: string;
  wallet: string;
  route: string;
  key: string;
}

const WHERE = "deployment_id = $1 AND wallet = $2 AND route = $3 AND key = $4";
const scopeValues = (scope: KeyScope) => [scope.deploymentId, scope.wallet, scope.route, scope.key];

export async function purgeExpiredKey(db: Db, scope: KeyScope): Promise<void> {
  await db.query(
    `DELETE FROM idempotency_keys WHERE ${WHERE} AND expires_at < now()`,
    scopeValues(scope),
  );
}

// false if taken, waits for concurrent holder
export async function claimKey(
  db: Db,
  scope: KeyScope,
  digest: string,
  ttlSeconds: number,
): Promise<boolean> {
  const result = await db.query(
    `INSERT INTO idempotency_keys (deployment_id, wallet, route, key, request_digest, status, response, expires_at)
     VALUES ($1, $2, $3, $4, $5, 0, 'null', now() + make_interval(secs => $6))
     ON CONFLICT DO NOTHING`,
    [...scopeValues(scope), digest, ttlSeconds],
  );
  return result.rowCount === 1;
}

export function readKey(
  db: Db,
  scope: KeyScope,
): Promise<{ request_digest: string; status: number; response: unknown } | null> {
  return one(
    db,
    `SELECT request_digest, status, response FROM idempotency_keys WHERE ${WHERE}`,
    scopeValues(scope),
  );
}

export async function storeResult(
  db: Db,
  scope: KeyScope,
  status: number,
  response: unknown,
): Promise<void> {
  await db.query(`UPDATE idempotency_keys SET status = $5, response = $6 WHERE ${WHERE}`, [
    ...scopeValues(scope),
    status,
    JSON.stringify(response ?? null),
  ]);
}
