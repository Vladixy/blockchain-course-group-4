import type { CheckResultDto, FilePurpose, ProductStatus } from "@group4/shared";
import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";
import { notDeleted } from "../../db/soft-delete.ts";
import type { PreparedFile } from "../../storage/artifact-intake.ts";

export interface FileRow {
  id: string;
  owner_wallet: string;
  purpose: FilePurpose;
  storage_name: string;
  original_name: string;
  mime: string;
  size_bytes: number;
  stored_bytes: number;
  plaintext_sha256: string;
  ciphertext_sha256: string | null;
  iv: string | null;
  auth_tag: string | null;
  wrapped_key: string | null;
  checks: CheckResultDto[];
}

export async function insertFile(
  db: Db,
  deploymentId: string,
  owner: string,
  f: PreparedFile
): Promise<void> {
  await db.query(
    `INSERT INTO files (id, deployment_id, owner_wallet, purpose, storage_name, original_name, mime, size_bytes,
                        stored_bytes, plaintext_sha256, ciphertext_sha256, iv, auth_tag, wrapped_key, checks)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [
      f.id,
      deploymentId,
      owner,
      f.purpose,
      f.storageName,
      f.originalName,
      f.mime,
      f.sizeBytes,
      f.storedBytes,
      f.sha256,
      f.encryption?.ciphertextSha256 ?? null,
      f.encryption?.iv ?? null,
      f.encryption?.authTag ?? null,
      f.encryption?.wrappedKey ?? null,
      JSON.stringify(f.checks),
    ]
  );
}

export function findFile(db: Db, deploymentId: string, id: string): Promise<FileRow | null> {
  return one<FileRow>(
    db,
    `SELECT * FROM files f WHERE f.deployment_id = $1 AND f.id = $2 AND ${notDeleted("f")}`,
    [deploymentId, id]
  );
}

export function findFiles(db: Db, deploymentId: string, ids: string[]): Promise<FileRow[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return many<FileRow>(
    db,
    `SELECT * FROM files f WHERE f.deployment_id = $1 AND f.id = ANY($2::uuid[]) AND ${notDeleted("f")}`,
    [deploymentId, ids]
  );
}

export interface DeliveryLink {
  order_id: string;
  order_key: string;
  buyer_wallet: string;
  seller_wallet: string;
  arbitrator_wallet: string | null;
  uploader_wallet: string;
  submitted: boolean;
  chain_state: string | null;
}

export function deliveryLinks(db: Db, fileId: string): Promise<DeliveryLink[]> {
  return many<DeliveryLink>(
    db,
    `SELECT o.id AS order_id, o.order_key, o.buyer_wallet, o.seller_wallet, o.arbitrator_wallet,
            d.uploader_wallet, d.submitted, o.chain_state
     FROM deliveries d JOIN orders o ON o.id = d.order_id
     WHERE (d.final_file_id = $1 OR d.preview_file_id = $1
            OR EXISTS (SELECT 1 FROM delivery_files df WHERE df.delivery_id = d.id
                       AND (df.file_id = $1 OR df.preview_file_id = $1)))
       AND ${notDeleted("d")} AND ${notDeleted("o")}`,
    [fileId]
  );
}

export interface ProductLink {
  product_id: string;
  product_key: string;
  creator_wallet: string;
  status: ProductStatus;
  hidden: boolean;
  title: string;
  // false for an unused draft file
  is_current: boolean;
}

// via the product row or a snapshot
export function productLinks(db: Db, fileId: string): Promise<ProductLink[]> {
  return many<ProductLink>(
    db,
    `SELECT p.id AS product_id, p.product_key, p.creator_wallet, p.status, p.hidden, p.title,
            (p.final_file_id = $1 OR p.preview_file_id = $1) AS is_current
     FROM products p
     WHERE ${notDeleted("p")} AND (p.final_file_id = $1 OR p.preview_file_id = $1
           OR EXISTS (SELECT 1 FROM product_snapshots s WHERE s.product_id = p.id
                      AND (s.final_file_id = $1 OR s.preview_file_id = $1)))`,
    [fileId]
  );
}

export interface EvidenceLink {
  buyer_wallet: string;
  seller_wallet: string;
  arbitrator_wallet: string | null;
  dispute_opened: boolean;
}

export function evidenceLinks(db: Db, fileId: string): Promise<EvidenceLink[]> {
  return many<EvidenceLink>(
    db,
    `SELECT o.buyer_wallet, o.seller_wallet, o.arbitrator_wallet, o.dispute_opened
     FROM evidence e JOIN disputes d ON d.id = e.dispute_id JOIN orders o ON o.id = d.order_id
     WHERE e.file_id = $1`,
    [fileId]
  );
}

export interface ListingMediaLink {
  creator_wallet: string;
  status: string;
  hidden: boolean;
}

export function listingMediaLinks(db: Db, fileId: string): Promise<ListingMediaLink[]> {
  return many<ListingMediaLink>(
    db,
    `SELECT l.creator_wallet, l.status, l.hidden
     FROM listing_media m JOIN commission_listings l ON l.id = m.listing_id
     WHERE (m.display_file_id = $1 OR m.thumb_file_id = $1) AND ${notDeleted("l")}`,
    [fileId]
  );
}

export async function recordUploadEvent(db: Db, deploymentId: string, wallet: string): Promise<void> {
  await db.query("INSERT INTO upload_events (deployment_id, wallet) VALUES ($1, $2)", [deploymentId, wallet]);
}

export async function uploadsInLastHour(db: Db, deploymentId: string, wallet: string): Promise<number> {
  const row = await one<{ count: string }>(
    db,
    "SELECT count(*) AS count FROM upload_events WHERE deployment_id = $1 AND wallet = $2 AND created_at > now() - interval '1 hour'",
    [deploymentId, wallet]
  );
  return Number(row?.count ?? 0);
}
