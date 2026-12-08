import type { LicenceMode, SettlementOutcome } from "../enums/index.ts";
import type { OrderTermsJson, TypedDataDomainJson } from "../typed-data/order-terms.ts";
import type { LegalIdentity } from "./profiles.ts";

export interface PartyRecordDto {
  wallet: string;
  detailsHash: string;
  // own party always, other once disputed
  details: LegalIdentity | null;
  detailsCanonical: string | null;
}

export interface AgreementRecordDto {
  generatedAt: string;
  // read directly from the chain
  reflectsBlock: { number: number; hash: string; timestamp: number };
  deployment: { deploymentId: string; chainId: number; contractAddress: string };
  orderId: string;
  orderKey: string;
  requestId: string;
  reader: "BUYER" | "SELLER";
  buyer: PartyRecordDto;
  seller: PartyRecordDto;
  partyDetailsHash: string;
  detailsReleased: boolean;
  brief: { canonical: string; hash: string; text: string };
  price: {
    priceWei: string;
    feeBps: number;
    feeWei: string;
    disputeDepositBps: number;
    disputeDepositWei: string;
  };
  licence: {
    mode: LicenceMode;
    templateVersion: number;
    templateHash: string;
    templateText: string;
  };
  durations: { deliverySeconds: number; reviewSeconds: number; arbitrationSeconds: number };
  offer: { createdAt: number; fundingExpiry: number };
  arbitrator: { wallet: string; displayName: string };
  timeoutFallback: string;
  typedData: {
    domain: TypedDataDomainJson;
    types: Record<string, { name: string; type: string }[]>;
    message: OrderTermsJson;
    digest: string;
  };
  signatures: { buyer: string; seller: string };
  chain: {
    state: string;
    fundedAt: number | null;
    deliveryDeadline: number | null;
    reviewDeadline: number | null;
    arbitrationDeadline: number | null;
    contentHash: string | null;
    manifestHash: string | null;
    reasonHash: string | null;
    resolutionHash: string | null;
    outcome: SettlementOutcome | null;
    buyerRefundWei: string | null;
    licenceGranted: boolean;
  };
  transactions: { event: string; txHash: string; blockNumber: number; blockTime: number }[];
  verification: string[];
  contactEmail: string;
}
