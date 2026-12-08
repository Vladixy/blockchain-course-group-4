import type {
  ChainOrderState,
  LicenceMode,
  SettlementOutcome,
  StoredRequestState,
} from "@group4/shared";
import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";
import { notDeleted } from "../../db/soft-delete.ts";
import type { Cursor } from "../../http/pagination.ts";

export interface OrderRow {
  id: string;
  request_id: string;
  order_key: string;
  buyer_wallet: string;
  seller_wallet: string;
  listing_id: string | null;
  listing_version: number | null;
  listing_snapshot: { title: string } | null;
  licence_mode: LicenceMode;
  brief_canonical: string | null;
  brief_hash: string | null;
  accepted_arbitrators: string[];
  request_state: StoredRequestState;
  reject_reason: string | null;
  metadata_available: boolean;
  created_at: Date;
  expires_at: Date;
  invalidated: boolean;
  chain_state: Exclude<ChainOrderState, "NONE"> | null;
  price_wei: string | null;
  arbitrator_wallet: string | null;
  funded_at: number | null;
  delivery_deadline: number | null;
  review_deadline: number | null;
  arbitration_deadline: number | null;
  content_hash: string | null;
  manifest_hash: string | null;
  reason_hash: string | null;
  resolution_hash: string | null;
  outcome: SettlementOutcome | null;
  buyer_refund_wei: string | null;
  seller_credit_wei: string | null;
  fee_wei: string | null;
  licence_granted: boolean;
  deposit_wei: string | null;
  deposit_recipient: string | null;
  settled_at: number | null;
  product_published: boolean;
  dispute_opened: boolean;
}

const LIVE = notDeleted("o");

export function findOrder(db: Db, deploymentId: string, id: string): Promise<OrderRow | null> {
  return one<OrderRow>(
    db,
    `SELECT * FROM orders o WHERE o.deployment_id = $1 AND o.id = $2 AND ${LIVE}`,
    [deploymentId, id],
  );
}

// one request transition wins
export function lockOrder(db: Db, deploymentId: string, id: string): Promise<OrderRow | null> {
  return one<OrderRow>(
    db,
    `SELECT * FROM orders o WHERE o.deployment_id = $1 AND o.id = $2 AND ${LIVE} FOR UPDATE`,
    [deploymentId, id],
  );
}

export function findOrderByKey(
  db: Db,
  deploymentId: string,
  orderKey: string,
): Promise<OrderRow | null> {
  return one<OrderRow>(
    db,
    `SELECT * FROM orders o WHERE o.deployment_id = $1 AND o.order_key = $2 AND ${LIVE}`,
    [deploymentId, orderKey],
  );
}

export type OrderListRole = "BUYER" | "SELLER" | "ARBITRATOR" | "PARTY";

// arbitrator: confirmed disputes only
export function listOrders(
  db: Db,
  deploymentId: string,
  wallet: string,
  role: OrderListRole,
  cursor: Cursor | null,
  limit: number,
): Promise<OrderRow[]> {
  const who: Record<OrderListRole, string> = {
    BUYER: "o.buyer_wallet = $2",
    SELLER: "o.seller_wallet = $2",
    PARTY: "(o.buyer_wallet = $2 OR o.seller_wallet = $2)",
    ARBITRATOR: "(o.arbitrator_wallet = $2 AND o.dispute_opened)",
  };
  const values: unknown[] = [deploymentId, wallet];
  let page = "";
  if (cursor !== null) {
    values.push(cursor.createdAt, cursor.id);
    page = "AND (o.created_at, o.id) < ($3::timestamptz, $4::uuid)";
  }
  values.push(limit + 1);
  return many<OrderRow>(
    db,
    `SELECT * FROM orders o WHERE o.deployment_id = $1 AND ${who[role]} AND ${LIVE} ${page}
     ORDER BY o.created_at DESC, o.id DESC LIMIT $${values.length}`,
    values,
  );
}

export async function markExpired(db: Db, id: string): Promise<void> {
  await db.query(
    "UPDATE orders SET request_state = 'EXPIRED', version = version + 1 WHERE id = $1 AND request_state = 'REQUESTED'",
    [id],
  );
}

export interface ChainEventRow {
  name: string;
  tx_hash: string;
  block_number: number;
  block_time: number;
  args: Record<string, string | number | boolean>;
}

export function eventsForResource(
  db: Db,
  deploymentId: string,
  resourceKey: string,
): Promise<ChainEventRow[]> {
  return many<ChainEventRow>(
    db,
    `SELECT name, tx_hash, block_number, block_time, args FROM chain_events
     WHERE deployment_id = $1 AND resource_key = $2 ORDER BY block_number, log_index`,
    [deploymentId, resourceKey],
  );
}
