import type { Db } from "./client.ts";

// sole reader of USE_SOFT_DELETE, sole deleter
export const DELETABLE_TABLES = ["commission_listings", "orders", "deliveries", "products", "files"] as const;
export type DeletableTable = (typeof DELETABLE_TABLES)[number];

// every query on a deletable table uses it
export function notDeleted(alias: string): string {
  if (!/^[a-z_]+$/.test(alias)) throw new Error("Invalid table alias");
  return `${alias}.deleted_at IS NULL`;
}

export interface DeletedFile {
  id: string;
  storageName: string;
  purpose: string;
  storedBytes: number;
}

export interface DeleteOutcome {
  // caller erases bytes, releases quota
  erasedFiles: DeletedFile[];
}

// never pass files another manifest references
export async function deleteRecord(
  db: Db,
  useSoftDelete: boolean,
  table: DeletableTable,
  id: string,
  fileIds: string[]
): Promise<DeleteOutcome> {
  if (!DELETABLE_TABLES.includes(table)) throw new Error(`Table ${table} is not deletable`);
  if (useSoftDelete) {
    await db.query(`UPDATE ${table} SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL`, [id]);
    if (fileIds.length > 0) {
      await db.query(
        "UPDATE files SET deleted_at = now() WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL",
        [fileIds]
      );
    }
    return { erasedFiles: [] };
  }

  await db.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
  return deleteFiles(db, false, fileIds);
}

// for files whose owning row is already gone
export async function deleteFiles(db: Db, useSoftDelete: boolean, fileIds: string[]): Promise<DeleteOutcome> {
  if (fileIds.length === 0) return { erasedFiles: [] };
  if (useSoftDelete) {
    await db.query("UPDATE files SET deleted_at = now() WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL", [
      fileIds,
    ]);
    return { erasedFiles: [] };
  }
  await db.query("DELETE FROM artifact_manifests WHERE final_file_id = ANY($1::uuid[])", [fileIds]);
  const removed = await db.query<{
    id: string;
    storage_name: string;
    purpose: string;
    stored_bytes: number;
  }>("DELETE FROM files WHERE id = ANY($1::uuid[]) RETURNING id, storage_name, purpose, stored_bytes", [
    fileIds,
  ]);
  return {
    erasedFiles: removed.rows.map((row) => ({
      id: row.id,
      storageName: row.storage_name,
      purpose: row.purpose,
      storedBytes: row.stored_bytes,
    })),
  };
}
