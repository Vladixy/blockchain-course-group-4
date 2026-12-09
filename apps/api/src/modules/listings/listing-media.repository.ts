import type { MediaKind } from "@group4/shared";
import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";

export interface ListingMediaRow {
  id: string;
  listing_id: string;
  kind: MediaKind;
  display_file_id: string;
  thumb_file_id: string;
  original_name: string;
  width: number;
  height: number;
  is_cover: boolean;
  created_at: Date;
}

export async function insertMedia(
  db: Db,
  m: {
    id: string;
    deploymentId: string;
    listingId: string;
    kind: MediaKind;
    displayFileId: string;
    thumbFileId: string;
    originalName: string;
    width: number;
    height: number;
  }
): Promise<void> {
  // the first media item becomes the cover
  await db.query(
    `INSERT INTO listing_media (id, deployment_id, listing_id, kind, display_file_id, thumb_file_id,
                                original_name, width, height, is_cover)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
             NOT EXISTS (SELECT 1 FROM listing_media WHERE listing_id = $3 AND is_cover))`,
    [
      m.id,
      m.deploymentId,
      m.listingId,
      m.kind,
      m.displayFileId,
      m.thumbFileId,
      m.originalName,
      m.width,
      m.height,
    ]
  );
}

export function mediaOfListings(db: Db, listingIds: string[]): Promise<ListingMediaRow[]> {
  if (listingIds.length === 0) return Promise.resolve([]);
  return many<ListingMediaRow>(
    db,
    "SELECT * FROM listing_media WHERE listing_id = ANY($1::uuid[]) ORDER BY created_at, id",
    [listingIds]
  );
}

export async function countMedia(db: Db, listingId: string): Promise<number> {
  const row = await one<{ count: string }>(
    db,
    "SELECT count(*) AS count FROM listing_media WHERE listing_id = $1",
    [listingId]
  );
  return Number(row?.count ?? 0);
}

export function findMedia(db: Db, listingId: string, mediaId: string): Promise<ListingMediaRow | null> {
  return one<ListingMediaRow>(db, "SELECT * FROM listing_media WHERE listing_id = $1 AND id = $2", [
    listingId,
    mediaId,
  ]);
}

export async function setCover(db: Db, listingId: string, mediaId: string): Promise<void> {
  // clear first: the unique index allows one cover per listing
  await db.query("UPDATE listing_media SET is_cover = false WHERE listing_id = $1 AND is_cover", [listingId]);
  await db.query("UPDATE listing_media SET is_cover = true WHERE listing_id = $1 AND id = $2", [
    listingId,
    mediaId,
  ]);
}

export async function deleteMedia(db: Db, mediaId: string): Promise<void> {
  await db.query("DELETE FROM listing_media WHERE id = $1", [mediaId]);
}

// after the cover is removed, the oldest remaining item takes over
export async function ensureCover(db: Db, listingId: string): Promise<void> {
  await db.query(
    `UPDATE listing_media SET is_cover = true
     WHERE id = (SELECT id FROM listing_media WHERE listing_id = $1 ORDER BY created_at, id LIMIT 1)
       AND NOT EXISTS (SELECT 1 FROM listing_media WHERE listing_id = $1 AND is_cover)`,
    [listingId]
  );
}
