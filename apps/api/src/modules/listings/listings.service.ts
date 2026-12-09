import { randomUUID } from "node:crypto";
import type {
  CreateListingRequest,
  ListingDto,
  ListingSearch,
  Page,
  PatchListingRequest,
} from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { deleteRecord } from "../../db/soft-delete.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { decodeCursor, toPage } from "../../http/pagination.ts";
import { eraseDeleted } from "../files/files.service.ts";
import { displayNames, isReservedWallet } from "../profiles/profiles.service.ts";
import { mediaByListing, mediaFileIds } from "./listing-media.service.ts";
import * as repo from "./listings.repository.ts";
import type { ListingRow } from "./listings.repository.ts";
import { toListingDto } from "./listings.serializer.ts";

async function serialize(ctx: AppContext, rows: ListingRow[]): Promise<ListingDto[]> {
  const nameOf = await displayNames(
    ctx,
    rows.map((row) => row.creator_wallet)
  );
  const media = await mediaByListing(
    ctx.db,
    rows.map((row) => row.id)
  );
  return rows.map((row) => toListingDto(row, nameOf(row.creator_wallet), media.get(row.id)));
}

async function ownListing(ctx: AppContext, db: Db, auth: AuthContext, id: string): Promise<ListingRow> {
  const row = await repo.findListing(db, ctx.manifest.deploymentId, id);
  // public resource, so 403 not 404
  if (row === null) throw errors.notFound();
  if (row.creator_wallet !== auth.wallet) throw errors.forbidden("Only the creator can change this listing");
  return row;
}

export async function createListing(ctx: AppContext, tx: Db, auth: AuthContext, input: CreateListingRequest) {
  if (isReservedWallet(ctx, auth.wallet)) {
    throw errors.forbidden("Arbitrator and treasury accounts cannot trade, so they cannot publish listings");
  }
  const id = randomUUID();
  await repo.insertListing(tx, ctx.manifest.deploymentId, id, auth.wallet, input);
  const row = await repo.findListing(tx, ctx.manifest.deploymentId, id);
  if (row === null) throw new Error("Listing missing after insert");
  return (await serialize(ctx, [row]))[0];
}

// existing orders keep their snapshot
export async function updateListing(
  ctx: AppContext,
  auth: AuthContext,
  id: string,
  expectedVersion: number,
  input: PatchListingRequest
) {
  const row = await ownListing(ctx, ctx.db, auth, id);
  if (input.status === "DRAFT" && row.was_published) {
    throw errors.conflict("A listing that was published cannot go back to draft; deactivate it instead");
  }
  if (!(await repo.updateListing(ctx.db, id, expectedVersion, input))) {
    throw errors.conflict(
      "This listing changed since you opened it; reload and try again",
      "VERSION_CONFLICT",
      {
        currentVersion: row.version,
      }
    );
  }
  return getListing(ctx, auth, id);
}

export async function getListing(ctx: AppContext, auth: AuthContext | null, id: string) {
  const row = await repo.findListing(ctx.db, ctx.manifest.deploymentId, id);
  const isOwner = row !== null && auth !== null && row.creator_wallet === auth.wallet;
  if (row === null || (!isOwner && (row.status !== "ACTIVE" || row.hidden))) throw errors.notFound();
  return (await serialize(ctx, [row]))[0];
}

export async function searchListings(ctx: AppContext, query: ListingSearch): Promise<Page<ListingDto>> {
  const rows = await repo.searchPublic(
    ctx.db,
    ctx.manifest.deploymentId,
    query,
    decodeCursor(query.cursor),
    query.limit
  );
  const nameOf = await displayNames(
    ctx,
    rows.map((row) => row.creator_wallet)
  );
  const media = await mediaByListing(
    ctx.db,
    rows.map((row) => row.id)
  );
  return toPage(rows, query.limit, ctx.sync.indexedBlock, (row) =>
    toListingDto(row, nameOf(row.creator_wallet), media.get(row.id))
  );
}

export async function listOwnListings(ctx: AppContext, auth: AuthContext): Promise<ListingDto[]> {
  return serialize(ctx, await repo.listOwn(ctx.db, ctx.manifest.deploymentId, auth.wallet));
}

export async function deleteListing(ctx: AppContext, auth: AuthContext, id: string): Promise<void> {
  const row = await ownListing(ctx, ctx.db, auth, id);
  if (row.was_published) {
    throw errors.conflict("A published listing cannot be deleted; deactivate it instead", "NOT_DELETABLE");
  }
  const outcome = await deleteRecord(
    ctx.db,
    ctx.config.useSoftDelete,
    "commission_listings",
    id,
    await mediaFileIds(ctx.db, id)
  );
  await eraseDeleted(ctx, outcome);
}

// locked for the caller's transaction
export async function requestableListing(ctx: AppContext, db: Db, id: string): Promise<ListingRow> {
  const row = await repo.findListing(db, ctx.manifest.deploymentId, id);
  if (row === null || row.status !== "ACTIVE" || row.hidden)
    throw errors.notFound("This listing is not available");
  return row;
}

export async function setListingHidden(
  ctx: AppContext,
  db: Db,
  id: string,
  hidden: boolean
): Promise<string> {
  const row = await repo.findListing(db, ctx.manifest.deploymentId, id);
  if (row === null) throw errors.notFound("No such listing");
  await repo.setHidden(db, ctx.manifest.deploymentId, id, hidden);
  return row.title;
}

export async function listingTitles(
  ctx: AppContext,
  ids: string[]
): Promise<Map<string, { title: string; hidden: boolean }>> {
  const result = new Map<string, { title: string; hidden: boolean }>();
  for (const id of new Set(ids)) {
    const row = await repo.findListing(ctx.db, ctx.manifest.deploymentId, id);
    if (row !== null) result.set(id, { title: row.title, hidden: row.hidden });
  }
  return result;
}
