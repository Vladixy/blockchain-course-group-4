import type { PreviewMode } from "@group4/shared";
import type { Db } from "../../db/client.ts";
import { many, one } from "../../db/client.ts";
import { notDeleted } from "../../db/soft-delete.ts";

export interface DeliveryRow {
  id: string;
  order_id: string;
  uploader_wallet: string;
  final_file_id: string;
  preview_file_id: string | null;
  manifest_id: string;
  content_hash: string;
  manifest_hash: string;
  submitted: boolean;
  created_at: Date;
}

const LIVE = notDeleted("d");

export async function insertManifest(
  db: Db,
  m: {
    id: string;
    deploymentId: string;
    manifestHash: string;
    canonical: string;
    finalFileId: string;
    previewFileId: string | null;
    resourceKey: string;
    creator: string;
  }
): Promise<void> {
  await db.query(
    `INSERT INTO artifact_manifests (id, deployment_id, manifest_hash, canonical, final_file_id, preview_file_id, resource_key, creator_wallet)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      m.id,
      m.deploymentId,
      m.manifestHash,
      m.canonical,
      m.finalFileId,
      m.previewFileId,
      m.resourceKey,
      m.creator,
    ]
  );
}

export function findManifest(
  db: Db,
  id: string
): Promise<{ id: string; manifest_hash: string; canonical: string } | null> {
  return one(db, "SELECT id, manifest_hash, canonical FROM artifact_manifests WHERE id = $1", [id]);
}

export async function insertDelivery(
  db: Db,
  d: {
    id: string;
    deploymentId: string;
    orderId: string;
    uploader: string;
    finalFileId: string;
    previewFileId: string | null;
    manifestId: string;
    contentHash: string;
    manifestHash: string;
  }
): Promise<void> {
  await db.query(
    `INSERT INTO deliveries (id, deployment_id, order_id, uploader_wallet, final_file_id, preview_file_id, manifest_id, content_hash, manifest_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      d.id,
      d.deploymentId,
      d.orderId,
      d.uploader,
      d.finalFileId,
      d.previewFileId,
      d.manifestId,
      d.contentHash,
      d.manifestHash,
    ]
  );
}

export function findDelivery(db: Db, id: string): Promise<DeliveryRow | null> {
  return one<DeliveryRow>(db, `SELECT * FROM deliveries d WHERE d.id = $1 AND ${LIVE}`, [id]);
}

export function confirmedDelivery(db: Db, orderId: string): Promise<DeliveryRow | null> {
  return one<DeliveryRow>(
    db,
    `SELECT * FROM deliveries d WHERE d.order_id = $1 AND d.submitted AND ${LIVE}`,
    [orderId]
  );
}

export function uploadsOf(db: Db, orderId: string, uploader: string): Promise<DeliveryRow[]> {
  return many<DeliveryRow>(
    db,
    `SELECT * FROM deliveries d WHERE d.order_id = $1 AND d.uploader_wallet = $2 AND ${LIVE} ORDER BY d.created_at DESC`,
    [orderId, uploader]
  );
}

// prefers manifest match, else earliest
export async function confirmMatchingUpload(
  db: Db,
  orderId: string,
  seller: string,
  contentHash: string,
  manifestHash: string
): Promise<void> {
  await db.query(
    `UPDATE deliveries SET submitted = true
     WHERE id = (
       SELECT d.id FROM deliveries d
       WHERE d.order_id = $1 AND d.uploader_wallet = $2 AND d.content_hash = $3 AND ${LIVE}
         AND NOT EXISTS (SELECT 1 FROM deliveries x WHERE x.order_id = $1 AND x.submitted)
       ORDER BY (d.manifest_hash = $4) DESC, d.created_at ASC LIMIT 1
     )`,
    [orderId, seller, contentHash, manifestHash]
  );
}

export interface DeliveryFileRow {
  delivery_id: string;
  position: number;
  file_id: string;
  preview_file_id: string | null;
  preview_mode: PreviewMode;
}

export async function insertDeliveryFiles(
  db: Db,
  deliveryId: string,
  files: { fileId: string; previewFileId: string | null; previewMode: PreviewMode }[]
): Promise<void> {
  for (const [position, file] of files.entries()) {
    await db.query(
      `INSERT INTO delivery_files (delivery_id, position, file_id, preview_file_id, preview_mode)
       VALUES ($1, $2, $3, $4, $5)`,
      [deliveryId, position, file.fileId, file.previewFileId, file.previewMode]
    );
  }
}

// grouped by delivery, in position order
export async function filesOfDeliveries(
  db: Db,
  deliveryIds: string[]
): Promise<Map<string, DeliveryFileRow[]>> {
  const result = new Map<string, DeliveryFileRow[]>();
  if (deliveryIds.length === 0) return result;
  const rows = await many<DeliveryFileRow>(
    db,
    "SELECT * FROM delivery_files WHERE delivery_id = ANY($1::uuid[]) ORDER BY delivery_id, position",
    [deliveryIds]
  );
  for (const row of rows) {
    const list = result.get(row.delivery_id) ?? [];
    list.push(row);
    result.set(row.delivery_id, list);
  }
  return result;
}
