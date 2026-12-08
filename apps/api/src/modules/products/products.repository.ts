import type { ProductSourceType, ProductStatus, ProductTermsJson } from "@group4/shared";
import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";
import { notDeleted } from "../../db/soft-delete.ts";
import type { Cursor } from "../../http/pagination.ts";

export interface ProductRow {
  id: string;
  creator_wallet: string;
  source_type: ProductSourceType;
  source_order_id: string | null;
  title: string;
  description: string;
  price_wei: string;
  final_file_id: string | null;
  preview_file_id: string | null;
  version: number;
  status: ProductStatus;
  chain_product_id: string;
  product_key: string;
  metadata_available: boolean;
  active: boolean;
  content_hash: string | null;
  published_at: number | null;
  hidden: boolean;
  created_at: Date;
}

const LIVE = notDeleted("p");

export async function insertDraft(
  db: Db,
  p: {
    id: string;
    deploymentId: string;
    creator: string;
    sourceType: ProductSourceType;
    sourceOrderId: string | null;
    title: string;
    description: string;
    priceWei: string;
    finalFileId: string | null;
    previewFileId: string | null;
    chainProductId: string;
    productKey: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO products (id, deployment_id, creator_wallet, source_type, source_order_id, title, description, price_wei,
                           final_file_id, preview_file_id, status, chain_product_id, product_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'DRAFT', $11, $12)`,
    [
      p.id,
      p.deploymentId,
      p.creator,
      p.sourceType,
      p.sourceOrderId,
      p.title,
      p.description,
      p.priceWei,
      p.finalFileId,
      p.previewFileId,
      p.chainProductId,
      p.productKey,
    ],
  );
}

export function findProduct(db: Db, deploymentId: string, id: string): Promise<ProductRow | null> {
  return one<ProductRow>(
    db,
    `SELECT * FROM products p WHERE p.deployment_id = $1 AND p.id = $2 AND ${LIVE}`,
    [deploymentId, id],
  );
}

export function findProductByKey(
  db: Db,
  deploymentId: string,
  productKey: string,
): Promise<ProductRow | null> {
  return one<ProductRow>(
    db,
    `SELECT * FROM products p WHERE p.deployment_id = $1 AND p.product_key = $2 AND ${LIVE}`,
    [deploymentId, productKey],
  );
}

export async function updateDraft(
  db: Db,
  id: string,
  expectedVersion: number,
  f: { title: string; description: string; priceWei: string },
): Promise<boolean> {
  const result = await db.query(
    `UPDATE products p SET title = $3, description = $4, price_wei = $5, version = version + 1
     WHERE p.id = $1 AND p.version = $2 AND p.status = 'DRAFT' AND ${LIVE}`,
    [id, expectedVersion, f.title, f.description, f.priceWei],
  );
  return result.rowCount === 1;
}

export async function setDraftArtifacts(
  db: Db,
  id: string,
  finalFileId: string,
  previewFileId: string | null,
): Promise<void> {
  await db.query(
    "UPDATE products SET final_file_id = $2, preview_file_id = $3, version = version + 1 WHERE id = $1 AND status = 'DRAFT'",
    [id, finalFileId, previewFileId],
  );
}

export function listOwn(db: Db, deploymentId: string, creator: string): Promise<ProductRow[]> {
  return many<ProductRow>(
    db,
    `SELECT * FROM products p WHERE p.deployment_id = $1 AND p.creator_wallet = $2 AND ${LIVE} ORDER BY p.created_at DESC`,
    [deploymentId, creator],
  );
}

export function searchPublic(
  db: Db,
  deploymentId: string,
  filter: {
    q?: string | undefined;
    creator?: string | undefined;
    sourceType?: ProductSourceType | undefined;
  },
  cursor: Cursor | null,
  limit: number,
): Promise<ProductRow[]> {
  const conditions = [
    "p.deployment_id = $1",
    "p.status = 'PUBLISHED'",
    "p.active",
    "NOT p.hidden",
    "p.final_file_id IS NOT NULL",
    LIVE,
  ];
  const values: unknown[] = [deploymentId];
  if (filter.q !== undefined && filter.q !== "") {
    values.push(`%${filter.q.replace(/[%_\\]/g, "\\$&")}%`);
    conditions.push(`(p.title ILIKE $${values.length} OR p.description ILIKE $${values.length})`);
  }
  if (filter.creator !== undefined) {
    values.push(filter.creator);
    conditions.push(`p.creator_wallet = $${values.length}`);
  }
  if (filter.sourceType !== undefined) {
    values.push(filter.sourceType);
    conditions.push(`p.source_type = $${values.length}`);
  }
  if (cursor !== null) {
    values.push(cursor.createdAt, cursor.id);
    conditions.push(
      `(p.created_at, p.id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`,
    );
  }
  values.push(limit + 1);
  return many<ProductRow>(
    db,
    `SELECT * FROM products p WHERE ${conditions.join(" AND ")} ORDER BY p.created_at DESC, p.id DESC LIMIT $${values.length}`,
    values,
  );
}

// immutable; identical content is a no-op
export async function insertSnapshot(
  db: Db,
  s: {
    id: string;
    deploymentId: string;
    productId: string;
    title: string;
    description: string;
    metadataCanonical: string;
    metadataHash: string;
    manifestId: string;
    manifestHash: string;
    finalFileId: string;
    previewFileId: string | null;
    terms: ProductTermsJson;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO product_snapshots (id, deployment_id, product_id, title, description, metadata_canonical, metadata_hash,
                                    manifest_id, manifest_hash, final_file_id, preview_file_id, terms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     ON CONFLICT (product_id, metadata_hash, manifest_hash) DO NOTHING`,
    [
      s.id,
      s.deploymentId,
      s.productId,
      s.title,
      s.description,
      s.metadataCanonical,
      s.metadataHash,
      s.manifestId,
      s.manifestHash,
      s.finalFileId,
      s.previewFileId,
      JSON.stringify(s.terms),
    ],
  );
}

export async function manifestIdByHash(
  db: Db,
  deploymentId: string,
  manifestHash: string,
): Promise<string | null> {
  const row = await one<{ id: string }>(
    db,
    "SELECT id FROM artifact_manifests WHERE deployment_id = $1 AND manifest_hash = $2",
    [deploymentId, manifestHash],
  );
  return row?.id ?? null;
}

export async function setHidden(
  db: Db,
  deploymentId: string,
  id: string,
  hidden: boolean,
): Promise<void> {
  await db.query(
    `UPDATE products p SET hidden = $3 WHERE p.deployment_id = $1 AND p.id = $2 AND ${LIVE}`,
    [deploymentId, id, hidden],
  );
}

export async function hasLicence(
  db: Db,
  deploymentId: string,
  productKey: string,
  wallet: string,
): Promise<boolean> {
  const row = await one(
    db,
    "SELECT 1 FROM licences WHERE deployment_id = $1 AND kind = 'PRODUCT' AND resource_key = $2 AND licensee_wallet = $3",
    [deploymentId, productKey, wallet],
  );
  return row !== null;
}

export async function draftExistsForOrder(
  db: Db,
  deploymentId: string,
  orderId: string,
): Promise<boolean> {
  const row = await one(
    db,
    `SELECT 1 FROM products p WHERE p.deployment_id = $1 AND p.source_order_id = $2 AND ${LIVE}`,
    [deploymentId, orderId],
  );
  return row !== null;
}
