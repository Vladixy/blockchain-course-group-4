import type { OrderDto, OrderListQuery, OrderRole, Page } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { decodeCursor, toPage } from "../../http/pagination.ts";
import { disputeSummaryForOrder } from "../disputes/disputes.service.ts";
import { offerViewForOrder } from "../offers/offers.service.ts";
import { displayNames } from "../profiles/profiles.service.ts";
import { orderHasReview } from "../reviews/reviews.service.ts";
import { canViewOrder, roleInOrder } from "./orders.policy.ts";
import * as repo from "./orders.repository.ts";
import type { OrderListRole, OrderRow } from "./orders.repository.ts";
import { toOrderDto } from "./orders.serializer.ts";

export type { OrderRow } from "./orders.repository.ts";
export { isParty, roleInOrder } from "./orders.policy.ts";
export { agreementStateOf, effectiveRequestState } from "./orders.serializer.ts";

// 404 for everyone else, so ids reveal nothing
export async function loadViewableOrder(
  ctx: AppContext,
  db: Db,
  wallet: string,
  id: string,
): Promise<{ row: OrderRow; role: OrderRole }> {
  const row = await repo.findOrder(db, ctx.manifest.deploymentId, id);
  if (row === null || !canViewOrder(row, wallet)) throw errors.notFound();
  const role = roleInOrder(row, wallet);
  if (role === null) throw errors.notFound();
  return { row, role };
}

export async function loadPartyOrder(
  ctx: AppContext,
  db: Db,
  wallet: string,
  id: string,
  lock = false,
) {
  const row = lock
    ? await repo.lockOrder(db, ctx.manifest.deploymentId, id)
    : await repo.findOrder(db, ctx.manifest.deploymentId, id);
  const role = row === null ? null : roleInOrder(row, wallet);
  if (row === null || role === null || role === "ARBITRATOR") throw errors.notFound();
  return { row, role };
}

export function findOrderById(ctx: AppContext, db: Db, id: string): Promise<OrderRow | null> {
  return repo.findOrder(db, ctx.manifest.deploymentId, id);
}

export function findOrderByKey(
  ctx: AppContext,
  db: Db,
  orderKey: string,
): Promise<OrderRow | null> {
  return repo.findOrderByKey(db, ctx.manifest.deploymentId, orderKey);
}

export function orderEvents(ctx: AppContext, db: Db, orderKey: string) {
  return repo.eventsForResource(db, ctx.manifest.deploymentId, orderKey);
}

export const markRequestExpired = repo.markExpired;

async function buildDto(ctx: AppContext, row: OrderRow, role: OrderRole): Promise<OrderDto> {
  const [offer, events, dispute, hasReview, nameOf] = await Promise.all([
    offerViewForOrder(ctx, ctx.db, row.id),
    repo.eventsForResource(ctx.db, ctx.manifest.deploymentId, row.order_key),
    disputeSummaryForOrder(ctx, row.id, role === "BUYER"),
    orderHasReview(ctx, row.id),
    displayNames(ctx, [row.buyer_wallet, row.seller_wallet]),
  ]);
  return toOrderDto({
    row,
    role,
    offer,
    events,
    dispute,
    hasReview,
    nameOf,
    chainTime: ctx.sync.chainTime,
    indexedBlock: ctx.sync.indexedBlock,
  });
}

export async function getOrder(ctx: AppContext, auth: AuthContext, id: string): Promise<OrderDto> {
  const { row, role } = await loadViewableOrder(ctx, ctx.db, auth.wallet, id);
  return buildDto(ctx, row, role);
}

// arbitration cases only via role filter
export async function listOrders(
  ctx: AppContext,
  auth: AuthContext,
  query: OrderListQuery,
): Promise<Page<OrderDto>> {
  const listRole: OrderListRole = query.role ?? "PARTY";
  const rows = await repo.listOrders(
    ctx.db,
    ctx.manifest.deploymentId,
    auth.wallet,
    listRole,
    decodeCursor(query.cursor),
    query.limit,
  );
  const visible = rows.filter((row) => canViewOrder(row, auth.wallet));
  const dtos = new Map<string, OrderDto>();
  for (const row of visible) {
    const role = roleInOrder(row, auth.wallet);
    if (role !== null) dtos.set(row.id, await buildDto(ctx, row, role));
  }
  const page = toPage(rows, query.limit, ctx.sync.indexedBlock, (row) => dtos.get(row.id) ?? null);
  return { ...page, items: page.items.filter((item): item is OrderDto => item !== null) };
}
