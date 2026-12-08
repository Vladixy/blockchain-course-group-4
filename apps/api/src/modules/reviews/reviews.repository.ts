import type { SettlementOutcome } from "@group4/shared";
import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";
import type { Cursor } from "../../http/pagination.ts";

export interface ReviewRow {
  id: string;
  order_id: string;
  buyer_wallet: string;
  seller_wallet: string;
  rating: number;
  body: string;
  outcome: SettlementOutcome;
  created_at: Date;
}

// immutable; unique order_id
export async function insertReview(
  db: Db,
  r: {
    id: string;
    deploymentId: string;
    orderId: string;
    buyer: string;
    seller: string;
    rating: number;
    body: string;
    outcome: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO reviews (id, deployment_id, order_id, buyer_wallet, seller_wallet, rating, body, outcome)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [r.id, r.deploymentId, r.orderId, r.buyer, r.seller, r.rating, r.body, r.outcome],
  );
}

export async function existsForOrder(db: Db, orderId: string): Promise<boolean> {
  return (await one(db, "SELECT 1 FROM reviews WHERE order_id = $1", [orderId])) !== null;
}

export function findById(db: Db, id: string): Promise<ReviewRow | null> {
  return one<ReviewRow>(db, "SELECT * FROM reviews WHERE id = $1", [id]);
}

export function listForSeller(
  db: Db,
  deploymentId: string,
  seller: string,
  cursor: Cursor | null,
  limit: number,
): Promise<ReviewRow[]> {
  const values: unknown[] = [deploymentId, seller];
  let page = "";
  if (cursor !== null) {
    values.push(cursor.createdAt, cursor.id);
    page = "AND (created_at, id) < ($3::timestamptz, $4::uuid)";
  }
  values.push(limit + 1);
  return many<ReviewRow>(
    db,
    `SELECT * FROM reviews WHERE deployment_id = $1 AND seller_wallet = $2 ${page}
     ORDER BY created_at DESC, id DESC LIMIT $${values.length}`,
    values,
  );
}

export async function summaryForSeller(
  db: Db,
  deploymentId: string,
  seller: string,
): Promise<{ count: number; average: number | null }> {
  const row = await one<{ count: string; average: string | null }>(
    db,
    "SELECT count(*) AS count, avg(rating) AS average FROM reviews WHERE deployment_id = $1 AND seller_wallet = $2",
    [deploymentId, seller],
  );
  return {
    count: Number(row?.count ?? 0),
    average: row?.average === null || row?.average === undefined ? null : Number(row.average),
  };
}
