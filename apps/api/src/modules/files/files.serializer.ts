import type { FileRefDto } from "@group4/shared";
import type { FileRow } from "./files.repository.ts";

// never storage name, path, key or IV
export function toFileRef(row: FileRow): FileRefDto {
  return {
    id: row.id,
    purpose: row.purpose,
    name: row.original_name,
    mime: row.mime,
    sizeBytes: row.size_bytes,
    sha256: row.plaintext_sha256,
  };
}
