import type { LicenceMode } from "@group4/shared";
import type { Db } from "../../db/client.ts";

export interface NewRequest {
  id: string;
  deploymentId: string;
  requestId: string;
  orderKey: string;
  buyer: string;
  seller: string;
  listingId: string;
  listingVersion: number;
  listingSnapshot: Record<string, unknown>;
  licenceMode: LicenceMode;
  briefCanonical: string;
  briefHash: string;
  acceptedArbitrators: string[];
  expiresAt: Date;
}

export async function insertRequest(db: Db, r: NewRequest): Promise<void> {
  await db.query(
    `INSERT INTO orders
       (id, deployment_id, request_id, order_key, buyer_wallet, seller_wallet, listing_id, listing_version,
        listing_snapshot, licence_mode, brief_canonical, brief_hash, accepted_arbitrators, request_state, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'REQUESTED', $14)`,
    [
      r.id,
      r.deploymentId,
      r.requestId,
      r.orderKey,
      r.buyer,
      r.seller,
      r.listingId,
      r.listingVersion,
      JSON.stringify(r.listingSnapshot),
      r.licenceMode,
      r.briefCanonical,
      r.briefHash,
      r.acceptedArbitrators,
      r.expiresAt,
    ],
  );
}

// caller holds the row lock
export async function closeRequest(
  db: Db,
  id: string,
  state: "CANCELLED" | "REJECTED",
  rejectReason: string | null,
): Promise<boolean> {
  const result = await db.query(
    `UPDATE orders SET request_state = $2, reject_reason = $3, version = version + 1
     WHERE id = $1 AND request_state = 'REQUESTED'`,
    [id, state, rejectReason],
  );
  return result.rowCount === 1;
}
