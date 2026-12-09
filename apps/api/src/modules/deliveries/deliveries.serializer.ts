import type { CheckResultDto, DeliveryDraftDto, DeliveryFileDto } from "@group4/shared";
import type { DeliveryRow } from "./deliveries.repository.ts";

// files is never empty
export function toDraftDto(
  row: DeliveryRow,
  files: DeliveryFileDto[],
  checks: CheckResultDto[]
): DeliveryDraftDto {
  const first = files[0];
  if (first === undefined) throw new Error("A delivery has at least one file");
  return {
    deliveryId: row.id,
    contentHash: row.content_hash,
    manifestHash: row.manifest_hash,
    finalFile: first.file,
    previewFile: first.preview,
    files,
    checks,
    createdAt: row.created_at.toISOString(),
    confirmed: row.submitted,
  };
}
