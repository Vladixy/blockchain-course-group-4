import type { ListingStatus } from "@group4/shared";
import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";
import { notDeleted } from "../../db/soft-delete.ts";
import type { Cursor } from "../../http/pagination.ts";

export interface ListingRow {
  id: string;
  creator_wallet: string;
  title: string;
  description: string;
  offers_exclusive: boolean;
  offers_resale: boolean;
  exclusive_price_wei: string | null;
  resale_price_wei: string | null;
  status: ListingStatus;
  was_published: boolean;
  hidden: boolean;
  version: number;
  created_at: Date;
  updated_at: Date;
}

export interface ListingFields {
  title: string;
  description: string;
  offersExclusive: boolean;
  offersResale: boolean;
  exclusivePriceWei: string | null;
  resalePriceWei: string | null;
  status: ListingStatus;
}

const LIVE = notDeleted("l");

export async function insertListing(
  db: Db,
  deploymentId: string,
  id: string,
  creator: string,
  f: ListingFields,
) {
  await db.query(
    `INSERT INTO commission_listings
       (id, deployment_id, creator_wallet, title, description, offers_exclusive, offers_resale,
        exclusive_price_wei, resale_price_wei, status, was_published)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10 <> 'DRAFT')`,
    [
      id,
      deploymentId,
      creator,
      f.title,
      f.description,
      f.offersExclusive,
      f.offersResale,
      f.offersExclusive ? f.exclusivePriceWei : null,
      f.offersResale ? f.resalePriceWei : null,
      f.status,
    ],
  );
}

export function findListing(db: Db, deploymentId: string, id: string): Promise<ListingRow | null> {
  return one<ListingRow>(
    db,
    `SELECT * FROM commission_listings l WHERE l.deployment_id = $1 AND l.id = $2 AND ${LIVE}`,
    [deploymentId, id],
  );
}

// optimistic: false on version mismatch
export async function updateListing(
  db: Db,
  id: string,
  expectedVersion: number,
  f: ListingFields,
): Promise<boolean> {
  const result = await db.query(
    `UPDATE commission_listings l
     SET title = $3, description = $4, offers_exclusive = $5, offers_resale = $6,
         exclusive_price_wei = $7, resale_price_wei = $8, status = $9,
         was_published = was_published OR $9 <> 'DRAFT', version = version + 1, updated_at = now()
     WHERE l.id = $1 AND l.version = $2 AND ${LIVE}`,
    [
      id,
      expectedVersion,
      f.title,
      f.description,
      f.offersExclusive,
      f.offersResale,
      f.offersExclusive ? f.exclusivePriceWei : null,
      f.offersResale ? f.resalePriceWei : null,
      f.status,
    ],
  );
  return result.rowCount === 1;
}

export interface ListingFilter {
  q?: string | undefined;
  creator?: string | undefined;
  mode?: "EXCLUSIVE" | "RESALE_PERMITTED" | undefined;
}

export function searchPublic(
  db: Db,
  deploymentId: string,
  filter: ListingFilter,
  cursor: Cursor | null,
  limit: number,
) {
  const conditions = ["l.deployment_id = $1", "l.status = 'ACTIVE'", "NOT l.hidden", LIVE];
  const values: unknown[] = [deploymentId];
  if (filter.q !== undefined && filter.q !== "") {
    values.push(`%${filter.q.replace(/[%_\\]/g, "\\$&")}%`);
    conditions.push(`(l.title ILIKE $${values.length} OR l.description ILIKE $${values.length})`);
  }
  if (filter.creator !== undefined) {
    values.push(filter.creator);
    conditions.push(`l.creator_wallet = $${values.length}`);
  }
  if (filter.mode === "EXCLUSIVE") conditions.push("l.offers_exclusive");
  if (filter.mode === "RESALE_PERMITTED") conditions.push("l.offers_resale");
  if (cursor !== null) {
    values.push(cursor.createdAt, cursor.id);
    conditions.push(
      `(l.created_at, l.id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`,
    );
  }
  values.push(limit + 1);
  return many<ListingRow>(
    db,
    `SELECT * FROM commission_listings l WHERE ${conditions.join(" AND ")}
     ORDER BY l.created_at DESC, l.id DESC LIMIT $${values.length}`,
    values,
  );
}

export function listOwn(db: Db, deploymentId: string, creator: string): Promise<ListingRow[]> {
  return many<ListingRow>(
    db,
    `SELECT * FROM commission_listings l WHERE l.deployment_id = $1 AND l.creator_wallet = $2 AND ${LIVE}
     ORDER BY l.created_at DESC`,
    [deploymentId, creator],
  );
}

export async function setHidden(
  db: Db,
  deploymentId: string,
  id: string,
  hidden: boolean,
): Promise<boolean> {
  const result = await db.query(
    `UPDATE commission_listings l SET hidden = $3 WHERE l.deployment_id = $1 AND l.id = $2 AND ${LIVE}`,
    [deploymentId, id, hidden],
  );
  return result.rowCount === 1;
}
