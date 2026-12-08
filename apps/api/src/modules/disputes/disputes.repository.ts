import type { DisputeStatus } from "@group4/shared";
import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";
import type { Cursor } from "../../http/pagination.ts";

export interface DisputeRow {
  id: string;
  order_id: string;
  opener_wallet: string;
  reason: string | null;
  reason_canonical: string | null;
  reason_hash: string;
  status: DisputeStatus;
  opened_at: number | null;
  arbitration_deadline: number | null;
  created_at: Date;
}

export function findByOrder(db: Db, orderId: string): Promise<DisputeRow | null> {
  return one<DisputeRow>(db, "SELECT * FROM disputes WHERE order_id = $1", [orderId]);
}

export function findById(db: Db, deploymentId: string, id: string): Promise<DisputeRow | null> {
  return one<DisputeRow>(db, "SELECT * FROM disputes WHERE deployment_id = $1 AND id = $2", [
    deploymentId,
    id,
  ]);
}

export async function insertDraft(
  db: Db,
  d: {
    id: string;
    deploymentId: string;
    orderId: string;
    opener: string;
    reason: string;
    canonical: string;
    hash: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO disputes (id, deployment_id, order_id, opener_wallet, reason, reason_canonical, reason_hash, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'DRAFT')`,
    [d.id, d.deploymentId, d.orderId, d.opener, d.reason, d.canonical, d.hash],
  );
}

// arbitrated cases only once confirmed
export function listForWallet(
  db: Db,
  deploymentId: string,
  wallet: string,
  filter: "active" | "terminal" | undefined,
  cursor: Cursor | null,
  limit: number,
): Promise<DisputeRow[]> {
  const values: unknown[] = [deploymentId, wallet];
  const conditions = [
    "d.deployment_id = $1",
    `((o.buyer_wallet = $2 AND d.status <> 'ABANDONED')
      OR (o.seller_wallet = $2 AND d.status NOT IN ('DRAFT', 'ABANDONED'))
      OR (o.arbitrator_wallet = $2 AND o.dispute_opened))`,
  ];
  if (filter === "active") conditions.push("d.status = 'ACTIVE'");
  if (filter === "terminal") conditions.push("d.status IN ('RESOLVED', 'TIMED_OUT')");
  if (cursor !== null) {
    values.push(cursor.createdAt, cursor.id);
    conditions.push(
      `(d.created_at, d.id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`,
    );
  }
  values.push(limit + 1);
  return many<DisputeRow>(
    db,
    `SELECT d.* FROM disputes d JOIN orders o ON o.id = d.order_id
     WHERE ${conditions.join(" AND ")} ORDER BY d.created_at DESC, d.id DESC LIMIT $${values.length}`,
    values,
  );
}

export interface EvidenceRow {
  id: string;
  author_wallet: string;
  body: string;
  file_id: string | null;
  created_at: Date;
}

// append-only
export async function insertEvidence(
  db: Db,
  e: {
    id: string;
    deploymentId: string;
    disputeId: string;
    author: string;
    body: string;
    fileId: string | null;
  },
): Promise<void> {
  await db.query(
    "INSERT INTO evidence (id, deployment_id, dispute_id, author_wallet, body, file_id) VALUES ($1, $2, $3, $4, $5, $6)",
    [e.id, e.deploymentId, e.disputeId, e.author, e.body, e.fileId],
  );
}

export function evidenceOf(db: Db, disputeId: string): Promise<EvidenceRow[]> {
  return many<EvidenceRow>(
    db,
    "SELECT * FROM evidence WHERE dispute_id = $1 ORDER BY created_at, id",
    [disputeId],
  );
}

export interface ResolutionRow {
  resolution_hash: string;
  canonical: string;
  buyer_refund_wei: string;
  grant_licence: boolean;
  reason: string;
  created_at: Date;
}

// all kept by hash, never replaced
export async function insertResolution(
  db: Db,
  r: {
    id: string;
    deploymentId: string;
    disputeId: string;
    arbitrator: string;
    canonical: string;
    hash: string;
    buyerRefundWei: string;
    grantLicence: boolean;
    reason: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO dispute_resolutions (id, deployment_id, dispute_id, arbitrator_wallet, canonical, resolution_hash,
                                      buyer_refund_wei, grant_licence, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      r.id,
      r.deploymentId,
      r.disputeId,
      r.arbitrator,
      r.canonical,
      r.hash,
      r.buyerRefundWei,
      r.grantLicence,
      r.reason,
    ],
  );
}

export function resolutionsOf(db: Db, disputeId: string): Promise<ResolutionRow[]> {
  return many<ResolutionRow>(
    db,
    "SELECT * FROM dispute_resolutions WHERE dispute_id = $1 ORDER BY created_at DESC",
    [disputeId],
  );
}
