import { randomBytes, randomUUID } from "node:crypto";
import { buildBriefDocument, computeOrderKey, REQUEST_EXPIRY_SECONDS } from "@group4/shared";
import type { CreateOrderRequest, OrderDto } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { deleteRecord } from "../../db/soft-delete.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { requestableListing } from "../listings/listings.service.ts";
import {
  effectiveRequestState,
  getOrder,
  loadPartyOrder,
  markRequestExpired,
} from "../orders/orders.service.ts";
import type { OrderRow } from "../orders/orders.service.ts";
import {
  hasLegalIdentity,
  isApprovedArbitrator,
  isReservedWallet,
} from "../profiles/profiles.service.ts";
import * as repo from "./requests.repository.ts";

const randomBytes32 = () => `0x${randomBytes(32).toString("hex")}`;

export async function createRequest(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  input: CreateOrderRequest,
): Promise<{ id: string }> {
  ctx.sync.assertServing();
  if (isReservedWallet(ctx, auth.wallet)) {
    throw errors.forbidden("Arbitrator and treasury accounts cannot be a party to an order");
  }
  if (!(await hasLegalIdentity(ctx, tx, auth.wallet))) {
    throw errors.unprocessable(
      "Declare your legal identity in your profile before requesting a commission",
      "LEGAL_IDENTITY_REQUIRED",
    );
  }
  const listing = await requestableListing(ctx, tx, input.listingId);
  if (listing.creator_wallet === auth.wallet)
    throw errors.unprocessable("You cannot order from your own listing");
  if (listing.version !== input.listingVersion) {
    throw errors.conflict(
      "This listing changed since you opened it; reload it before requesting",
      "VERSION_CONFLICT",
      {
        currentVersion: listing.version,
      },
    );
  }
  const offered =
    input.licenceMode === "EXCLUSIVE" ? listing.offers_exclusive : listing.offers_resale;
  if (!offered) throw errors.unprocessable("This listing does not offer that licence mode");
  const unapproved = input.acceptedArbitrators.filter(
    (address) => !isApprovedArbitrator(ctx, address),
  );
  if (unapproved.length > 0) {
    throw errors.unprocessable(
      "The shortlist names an address that is not an approved arbitrator",
      "ARBITRATOR_NOT_ALLOWED",
      {
        unapproved,
      },
    );
  }

  const id = randomUUID();
  const requestId = randomBytes32();
  const brief = buildBriefDocument({
    salt: randomBytes32(),
    brief: input.brief,
    requestId,
    listingId: listing.id,
    listingVersion: listing.version,
    licenceMode: input.licenceMode,
  });
  await repo.insertRequest(tx, {
    id,
    deploymentId: ctx.manifest.deploymentId,
    requestId,
    orderKey: computeOrderKey(
      ctx.manifest.deploymentId,
      auth.wallet,
      listing.creator_wallet,
      requestId,
    ),
    buyer: auth.wallet,
    seller: listing.creator_wallet,
    listingId: listing.id,
    listingVersion: listing.version,
    // what the buyer saw; edits never rewrite it
    listingSnapshot: {
      title: listing.title,
      description: listing.description,
      offersExclusive: listing.offers_exclusive,
      offersResale: listing.offers_resale,
      exclusivePriceWei: listing.exclusive_price_wei,
      resalePriceWei: listing.resale_price_wei,
    },
    licenceMode: input.licenceMode,
    briefCanonical: brief.canonical,
    briefHash: brief.hash,
    acceptedArbitrators: input.acceptedArbitrators,
    expiresAt: new Date(Date.now() + REQUEST_EXPIRY_SECONDS * 1000),
  });
  return { id };
}

// marks stale requests expired here
export async function lockOpenRequest(
  ctx: AppContext,
  tx: Db,
  wallet: string,
  id: string,
): Promise<{ row: OrderRow; role: "BUYER" | "SELLER" }> {
  const { row, role } = await loadPartyOrder(ctx, tx, wallet, id, true);
  const state = effectiveRequestState(row);
  if (state === "EXPIRED" && row.request_state === "REQUESTED")
    await markRequestExpired(tx, row.id);
  if (state !== "REQUESTED") {
    throw errors.conflict(
      `This request is ${state.toLowerCase()} and can no longer change`,
      "ORDER_STATE_CONFLICT",
      { state },
    );
  }
  return { row, role };
}

export async function cancelRequest(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  id: string,
): Promise<{ id: string }> {
  const { row, role } = await lockOpenRequest(ctx, tx, auth.wallet, id);
  if (role !== "BUYER") throw errors.forbidden("Only the buyer can cancel a request");
  await repo.closeRequest(tx, row.id, "CANCELLED", null);
  return { id: row.id };
}

export async function rejectRequest(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  id: string,
  reason: string,
): Promise<{ id: string }> {
  const { row, role } = await lockOpenRequest(ctx, tx, auth.wallet, id);
  if (role !== "SELLER") throw errors.forbidden("Only the seller can reject a request");
  await repo.closeRequest(tx, row.id, "REJECTED", reason);
  return { id: row.id };
}

// only while unanswered
export async function deleteRequest(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  id: string,
): Promise<void> {
  const { row, role } = await loadPartyOrder(ctx, tx, auth.wallet, id, true);
  if (role !== "BUYER") throw errors.forbidden("Only the buyer can delete a request");
  if (row.request_state === "OFFERED" || row.chain_state !== null) {
    throw errors.conflict(
      "A request that received an offer is part of the record and cannot be deleted",
      "NOT_DELETABLE",
    );
  }
  await deleteRecord(tx, ctx.config.useSoftDelete, "orders", row.id, []);
}

export function viewAfter(ctx: AppContext, auth: AuthContext, id: string): Promise<OrderDto> {
  return getOrder(ctx, auth, id);
}
