import { z } from "zod";
import { LICENCE_MODES, MAX_ARBITRATORS, TEXT_LIMITS } from "../constants-and-enums.ts";
import type {
  AgreementState,
  ChainOrderState,
  DisputeStatus,
  LicenceMode,
  OrderDisplayState,
  OrderRole,
  SettlementOutcome,
  StoredRequestState,
} from "../enums/index.ts";
import type { OrderTermsJson, TypedDataDomainJson } from "../typed-data/order-terms.ts";
import type { OrderAction } from "../rules/order-actions.ts";
import {
  addressSchema,
  boundedText,
  bytes32Schema,
  paginationQuerySchema,
  positiveWeiSchema,
  secondsSchema,
  signatureSchema,
  uuidSchema,
} from "./primitives.ts";

export const createOrderSchema = z.object({
  listingId: uuidSchema,
  listingVersion: z.number().int().positive(),
  licenceMode: z.enum(LICENCE_MODES),
  brief: boundedText(1, TEXT_LIMITS.brief),
  acceptedArbitrators: z
    .array(addressSchema)
    .min(1, "Tick at least one arbitrator")
    .max(MAX_ARBITRATORS)
    .refine((list) => new Set(list).size === list.length, "Duplicate arbitrator"),
});
export type CreateOrderRequest = z.infer<typeof createOrderSchema>;

export const rejectOrderSchema = z.object({ reason: boundedText(0, TEXT_LIMITS.rejectReason) });
export type RejectOrderRequest = z.infer<typeof rejectOrderSchema>;

export const createOfferSchema = z.object({
  priceWei: positiveWeiSchema,
  deliveryDuration: secondsSchema,
  reviewDuration: secondsSchema,
  arbitrationDuration: secondsSchema,
  // unix seconds, chain time
  fundingExpiry: secondsSchema,
  arbitrator: addressSchema,
});
export type CreateOfferRequest = z.infer<typeof createOfferSchema>;

export const submitSignatureSchema = z.object({
  offerHash: bytes32Schema,
  signature: signatureSchema,
});
export type SubmitSignatureRequest = z.infer<typeof submitSignatureSchema>;

export const orderListQuerySchema = paginationQuerySchema.extend({
  role: z.enum(["BUYER", "SELLER", "ARBITRATOR"]).optional(),
});
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

export interface OfferDto {
  offerHash: string;
  terms: OrderTermsJson;
  signed: { buyer: boolean; seller: boolean };
  createdAt: string;
}

export interface ChainEventRefDto {
  name: string;
  txHash: string;
  blockNumber: number;
  blockTime: number;
}

export interface OrderChainDto {
  state: Exclude<ChainOrderState, "NONE">;
  priceWei: string;
  arbitrator: string;
  fundedAt: number;
  deliveryDeadline: number;
  reviewDeadline: number | null;
  arbitrationDeadline: number | null;
  contentHash: string | null;
  manifestHash: string | null;
  outcome: SettlementOutcome | null;
  buyerRefundWei: string | null;
  sellerCreditWei: string | null;
  feeWei: string | null;
  licenceGranted: boolean;
  depositWei: string | null;
  depositRecipient: string | null;
  settledAt: number | null;
  productPublished: boolean;
}

export interface OrderDto {
  id: string;
  requestId: string;
  orderKey: string;
  buyerWallet: string;
  sellerWallet: string;
  buyerName: string;
  sellerName: string;
  role: OrderRole;
  listing: { id: string; title: string; version: number } | null;
  licenceMode: LicenceMode;
  // null if funded outside the app
  brief: string | null;
  briefHash: string | null;
  acceptedArbitrators: string[];
  displayState: OrderDisplayState;
  requestState: StoredRequestState;
  agreementState: AgreementState;
  rejectReason: string | null;
  createdAt: string;
  requestExpiresAt: string;
  invalidated: boolean;
  offer: OfferDto | null;
  chain: OrderChainDto | null;
  events: ChainEventRefDto[];
  dispute: { id: string; status: DisputeStatus } | null;
  hasReview: boolean;
  metadataAvailable: boolean;
  // at indexed time, ui re-evaluates live
  allowedActions: OrderAction[];
  chainTime: number;
  indexedBlock: number;
}

export interface SigningPayloadDto {
  offerHash: string;
  briefCanonical: string;
  briefHash: string;
  // other party's details never included
  ownDetailsCanonical: string;
  buyerDetailsHash: string;
  sellerDetailsHash: string;
  partyDetailsHash: string;
  typedData: {
    domain: TypedDataDomainJson;
    types: Record<string, { name: string; type: string }[]>;
    primaryType: string;
    message: OrderTermsJson;
  };
  signatures: { buyer: string | null; seller: string | null };
  summary: {
    priceWei: string;
    feeWei: string;
    sellerNetWei: string;
    disputeDepositWei: string;
    licenceMode: LicenceMode;
    licenceTemplateHash: string;
    arbitrator: string;
    arbitratorName: string;
    fallback: string;
    sealedNotice: string;
  };
}

export interface SignatureResultDto {
  signed: { buyer: boolean; seller: boolean };
  agreementState: AgreementState;
}
