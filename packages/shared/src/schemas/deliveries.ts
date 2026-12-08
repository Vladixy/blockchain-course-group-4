import type { CheckResultDto, FileRefDto } from "./files.ts";

export interface DeliveryDraftDto {
  deliveryId: string;
  contentHash: string;
  manifestHash: string;
  finalFile: FileRefDto;
  previewFile: FileRefDto | null;
  checks: CheckResultDto[];
  createdAt: string;
  // on-chain hash points at this upload
  confirmed: boolean;
}

// hashes the seller passes to submitDelivery
export type UploadDeliveryDto = DeliveryDraftDto;

export interface DeliveryDto {
  onChain: { contentHash: string; manifestHash: string; reviewDeadline: number } | null;
  // upload matching the on-chain hash, if any
  confirmed: {
    deliveryId: string;
    manifestCanonical: string;
    manifestHash: string;
    manifestMatchesChain: boolean;
    finalFile: FileRefDto;
    previewFile: FileRefDto | null;
  } | null;
  checks: CheckResultDto[];
  canDownloadFinal: boolean;
  // seller only, unsubmitted uploads
  drafts: DeliveryDraftDto[];
  indexedBlock: number;
}
