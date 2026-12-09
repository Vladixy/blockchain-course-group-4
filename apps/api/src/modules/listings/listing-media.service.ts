import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { FILE_LIMITS } from "@group4/shared";
import type { ListingDto, ListingMediaDto } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { withTransaction } from "../../db/client.ts";
import { deleteFiles } from "../../db/soft-delete.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { intakeListingMedia } from "../../storage/media/listing-media.ts";
import { countUpload, eraseDeleted, persistPreparedFiles } from "../files/files.service.ts";
import * as repo from "./listing-media.repository.ts";
import type { ListingMediaRow } from "./listing-media.repository.ts";
import * as listings from "./listings.repository.ts";

export function toMediaDto(row: ListingMediaRow): ListingMediaDto {
  return {
    id: row.id,
    kind: row.kind,
    displayFileId: row.display_file_id,
    thumbFileId: row.thumb_file_id,
    originalName: row.original_name,
    isCover: row.is_cover,
    width: row.width,
    height: row.height,
  };
}

// by listing id; cover null when the listing has no media
export async function mediaByListing(
  db: Db,
  listingIds: string[]
): Promise<Map<string, Pick<ListingDto, "media" | "cover">>> {
  const result = new Map<string, Pick<ListingDto, "media" | "cover">>();
  for (const id of listingIds) result.set(id, { media: [], cover: null });
  for (const row of await repo.mediaOfListings(db, listingIds)) {
    const entry = result.get(row.listing_id);
    if (entry === undefined) continue;
    const dto = toMediaDto(row);
    entry.media.push(dto);
    if (dto.isCover) entry.cover = dto;
  }
  return result;
}

async function ownListing(ctx: AppContext, db: Db, auth: AuthContext, id: string) {
  const row = await listings.findListing(db, ctx.manifest.deploymentId, id);
  if (row === null) throw errors.notFound();
  if (row.creator_wallet !== auth.wallet) throw errors.forbidden("Only the creator can change this listing");
  return row;
}

export async function addMedia(
  ctx: AppContext,
  auth: AuthContext,
  listingId: string,
  req: Request
): Promise<ListingMediaDto> {
  // checked before any byte is processed
  await ownListing(ctx, ctx.db, auth, listingId);
  if ((await repo.countMedia(ctx.db, listingId)) >= FILE_LIMITS.maxListingMedia) {
    throw errors.conflict(`A listing can have at most ${FILE_LIMITS.maxListingMedia} images and videos`);
  }
  const media = await intakeListingMedia(ctx, req);
  try {
    return await withTransaction(ctx.db, async (tx) => {
      await ownListing(ctx, tx, auth, listingId);
      if ((await repo.countMedia(tx, listingId)) >= FILE_LIMITS.maxListingMedia) {
        throw errors.conflict(`A listing can have at most ${FILE_LIMITS.maxListingMedia} images and videos`);
      }
      await countUpload(ctx, tx, auth.wallet);
      await persistPreparedFiles(ctx, tx, auth.wallet, [media.display, media.thumb]);
      const id = randomUUID();
      await repo.insertMedia(tx, {
        id,
        deploymentId: ctx.manifest.deploymentId,
        listingId,
        kind: media.kind,
        displayFileId: media.display.id,
        thumbFileId: media.thumb.id,
        originalName: media.originalName,
        width: media.width,
        height: media.height,
      });
      const row = await repo.findMedia(tx, listingId, id);
      if (row === null) throw new Error("Listing media missing after insert");
      return toMediaDto(row);
    });
  } catch (error) {
    await media.discard();
    throw error;
  }
}

export async function setCover(ctx: AppContext, auth: AuthContext, listingId: string, mediaId: string) {
  await withTransaction(ctx.db, async (tx) => {
    await ownListing(ctx, tx, auth, listingId);
    if ((await repo.findMedia(tx, listingId, mediaId)) === null) throw errors.notFound();
    await repo.setCover(tx, listingId, mediaId);
  });
}

export async function removeMedia(ctx: AppContext, auth: AuthContext, listingId: string, mediaId: string) {
  const outcome = await withTransaction(ctx.db, async (tx) => {
    await ownListing(ctx, tx, auth, listingId);
    const row = await repo.findMedia(tx, listingId, mediaId);
    if (row === null) throw errors.notFound();
    await repo.deleteMedia(tx, row.id);
    await repo.ensureCover(tx, listingId);
    // the media row is gone, so its files can go too
    return deleteFiles(tx, ctx.config.useSoftDelete, [row.display_file_id, row.thumb_file_id]);
  });
  await eraseDeleted(ctx, outcome);
}

// files of a listing's media, for deleting the listing itself
export async function mediaFileIds(db: Db, listingId: string): Promise<string[]> {
  return (await repo.mediaOfListings(db, [listingId])).flatMap((row) => [
    row.display_file_id,
    row.thumb_file_id,
  ]);
}
