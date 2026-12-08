import { z } from "zod";
import { TEXT_LIMITS } from "../constants/index.ts";
import type { DisputeStatus, OrderRole, SettlementOutcome } from "../enums/index.ts";
import type { FileRefDto } from "./files.ts";
import { boundedText, paginationQuerySchema, weiSchema } from "./primitives.ts";

export const createDisputeSchema = z.object({ reason: boundedText(1, TEXT_LIMITS.disputeReason) });
export type CreateDisputeRequest = z.infer<typeof createDisputeSchema>;

export const evidenceFieldsSchema = z.object({ text: boundedText(1, TEXT_LIMITS.evidenceText) });

export const resolutionSchema = z.object({
  buyerRefundWei: weiSchema,
  grantLicence: z.boolean(),
  reason: boundedText(1, TEXT_LIMITS.resolutionReason),
});
export type ResolutionRequest = z.infer<typeof resolutionSchema>;

export const disputeListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["active", "terminal"]).optional(),
});

export interface EvidenceDto {
  id: string;
  authorWallet: string;
  authorRole: OrderRole;
  text: string;
  file: FileRefDto | null;
  createdAt: string;
}

export interface ResolutionDraftDto {
  resolutionHash: string;
  buyerRefundWei: string;
  grantLicence: boolean;
  reason: string;
  createdAt: string;
}

export interface DisputeDto {
  id: string;
  orderId: string;
  orderKey: string;
  status: DisputeStatus;
  role: OrderRole;
  buyerWallet: string;
  sellerWallet: string;
  arbitrator: string;
  priceWei: string;
  depositWei: string;
  // null if opened outside the app
  reason: string | null;
  reasonHash: string;
  reasonCanonical: string | null;
  openedAt: number | null;
  arbitrationDeadline: number | null;
  evidence: EvidenceDto[];
  // first confirmed resolution or timeout fallback
  outcome: {
    outcome: SettlementOutcome;
    buyerRefundWei: string;
    licenceGranted: boolean;
    resolutionHash: string | null;
    reason: string | null;
    settledAt: number;
  } | null;
  // arbitrator only, newest first
  resolutionDrafts: ResolutionDraftDto[];
  chainTime: number;
  indexedBlock: number;
}

export interface DisputeDraftDto {
  disputeId: string;
  orderKey: string;
  reasonHash: string;
  reasonCanonical: string;
  depositWei: string;
}

export interface ResolutionPreparedDto extends ResolutionDraftDto {
  orderKey: string;
  resolutionCanonical: string;
}
