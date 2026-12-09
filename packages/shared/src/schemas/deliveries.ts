import type { PreviewMode } from "../enums/index.ts";
import type { CheckResultDto, FileRefDto } from "./files.ts";

export interface DeliveryFileDto {
  file: FileRefDto;
  // watermarked, low resolution; image/jpeg or video/mp4
  preview: FileRefDto | null;
  previewMode: PreviewMode;
  checks: CheckResultDto[];
}

export interface DeliveryDraftDto {
  deliveryId: string;
  contentHash: string;
  manifestHash: string;
  // first file, kept for single-file consumers
  finalFile: FileRefDto;
  previewFile: FileRefDto | null;
  // every delivered file, in order
  files: DeliveryFileDto[];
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
    files: DeliveryFileDto[];
  } | null;
  checks: CheckResultDto[];
  canDownloadFinal: boolean;
  // seller only, unsubmitted uploads
  drafts: DeliveryDraftDto[];
  indexedBlock: number;
}
