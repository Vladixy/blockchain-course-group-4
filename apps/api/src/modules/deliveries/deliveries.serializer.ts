import type { CheckResultDto, DeliveryDraftDto, FileRefDto } from "@group4/shared";
import type { DeliveryRow } from "./deliveries.repository.ts";

export function toDraftDto(
  row: DeliveryRow,
  finalFile: FileRefDto,
  previewFile: FileRefDto | null,
  checks: CheckResultDto[],
): DeliveryDraftDto {
  return {
    deliveryId: row.id,
    contentHash: row.content_hash,
    manifestHash: row.manifest_hash,
    finalFile,
    previewFile,
    checks,
    createdAt: row.created_at.toISOString(),
    confirmed: row.submitted,
  };
}
