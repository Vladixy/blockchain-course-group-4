import type { OrderTermsJson, SignerRole } from "@group4/shared";
import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";

export interface OfferRow {
  id: string;
  order_id: string;
  offer_hash: string;
  terms: OrderTermsJson;
  buyer_details_canonical: string;
  buyer_details_hash: string;
  seller_details_canonical: string;
  seller_details_hash: string;
  party_details_hash: string;
  created_at: Date;
}

export interface SignatureRow {
  role: SignerRole;
  signer: string;
  signature: string;
}

// immutable: no update
export async function insertOffer(
  db: Db,
  o: {
    id: string;
    deploymentId: string;
    orderId: string;
    offerHash: string;
    terms: OrderTermsJson;
    buyerDetailsCanonical: string;
    buyerDetailsHash: string;
    sellerDetailsCanonical: string;
    sellerDetailsHash: string;
    partyDetailsHash: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO offers (id, deployment_id, order_id, offer_hash, terms, buyer_details_canonical, buyer_details_hash,
                         seller_details_canonical, seller_details_hash, party_details_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      o.id,
      o.deploymentId,
      o.orderId,
      o.offerHash,
      JSON.stringify(o.terms),
      o.buyerDetailsCanonical,
      o.buyerDetailsHash,
      o.sellerDetailsCanonical,
      o.sellerDetailsHash,
      o.partyDetailsHash,
    ],
  );
  await db.query(
    "UPDATE orders SET request_state = 'OFFERED', version = version + 1 WHERE id = $1",
    [o.orderId],
  );
}

export function findOfferByOrder(db: Db, orderId: string): Promise<OfferRow | null> {
  return one<OfferRow>(db, "SELECT * FROM offers WHERE order_id = $1", [orderId]);
}

export function signaturesOf(db: Db, offerId: string): Promise<SignatureRow[]> {
  return many<SignatureRow>(
    db,
    "SELECT role, signer, signature FROM offer_signatures WHERE offer_id = $1",
    [offerId],
  );
}

// first signature per role wins
export async function insertSignature(
  db: Db,
  offerId: string,
  role: SignerRole,
  signer: string,
  signature: string,
) {
  await db.query(
    `INSERT INTO offer_signatures (offer_id, role, signer, signature) VALUES ($1, $2, $3, $4)
     ON CONFLICT (offer_id, role) DO NOTHING`,
    [offerId, role, signer, signature],
  );
}
