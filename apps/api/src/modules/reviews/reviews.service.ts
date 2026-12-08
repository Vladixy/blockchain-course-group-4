import { randomUUID } from "node:crypto";
import type { CreateReviewRequest, Page, ProfileDto, ReviewDto } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { isUniqueViolation } from "../../db/client.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { decodeCursor, toPage } from "../../http/pagination.ts";
import { loadPartyOrder } from "../orders/orders.service.ts";
import { displayNames } from "../profiles/profiles.service.ts";
import * as repo from "./reviews.repository.ts";
import type { ReviewRow } from "./reviews.repository.ts";

function toDto(row: ReviewRow, buyerName: string): ReviewDto {
  return {
    id: row.id,
    buyerWallet: row.buyer_wallet,
    buyerName,
    sellerWallet: row.seller_wallet,
    rating: row.rating,
    text: row.body,
    outcome: row.outcome,
    createdAt: row.created_at.toISOString(),
  };
}

export function orderHasReview(ctx: AppContext, orderId: string): Promise<boolean> {
  return repo.existsForOrder(ctx.db, orderId);
}

export async function reviewSummaryFor(
  ctx: AppContext,
  wallet: string,
): Promise<ProfileDto["reviewSummary"]> {
  const summary = await repo.summaryForSeller(ctx.db, ctx.manifest.deploymentId, wallet);
  return {
    count: summary.count,
    averageRating: summary.average === null ? null : Math.round(summary.average * 10) / 10,
  };
}

// settled funded orders only; refunds count
export async function createReview(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  orderId: string,
  input: CreateReviewRequest,
): Promise<ReviewDto> {
  ctx.sync.assertSynced();
  const { row: order, role } = await loadPartyOrder(ctx, tx, auth.wallet, orderId);
  if (role !== "BUYER") throw errors.forbidden("Only the buyer of an order can review it");
  if (order.chain_state !== "SETTLED" || order.outcome === null) {
    throw errors.conflict("Only a settled, funded order can be reviewed", "ORDER_STATE_CONFLICT");
  }
  const id = randomUUID();
  try {
    await repo.insertReview(tx, {
      id,
      deploymentId: ctx.manifest.deploymentId,
      orderId: order.id,
      buyer: order.buyer_wallet,
      seller: order.seller_wallet,
      rating: input.rating,
      body: input.text,
      outcome: order.outcome,
    });
  } catch (error) {
    if (isUniqueViolation(error))
      throw errors.conflict("This order already has your review; reviews cannot be changed");
    throw error;
  }
  const row = await repo.findById(tx, id);
  if (row === null) throw new Error("Review missing after insert");
  const nameOf = await displayNames(ctx, [row.buyer_wallet]);
  return toDto(row, nameOf(row.buyer_wallet));
}

export async function listSellerReviews(
  ctx: AppContext,
  seller: string,
  query: { cursor?: string | undefined; limit: number },
): Promise<Page<ReviewDto>> {
  const rows = await repo.listForSeller(
    ctx.db,
    ctx.manifest.deploymentId,
    seller,
    decodeCursor(query.cursor),
    query.limit,
  );
  const nameOf = await displayNames(
    ctx,
    rows.map((row) => row.buyer_wallet),
  );
  return toPage(rows, query.limit, ctx.sync.indexedBlock, (row) =>
    toDto(row, nameOf(row.buyer_wallet)),
  );
}
