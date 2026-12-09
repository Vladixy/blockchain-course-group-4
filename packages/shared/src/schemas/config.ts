import type { MalwareScanner } from "../enums/index.ts";

export interface SyncStatusDto {
  indexedBlock: number;
  headBlock: number | null;
  lagBlocks: number | null;
  nodeReachable: boolean;
  halted: boolean;
  haltedReason: string | null;
}

export interface LicenceTemplateDto {
  version: number;
  hash: string;
  text: string;
}

export interface ArbitratorDto {
  address: string;
  displayName: string;
  isTreasury: boolean;
}

export interface ConfigDto {
  mode: "local" | "deployed";
  useDevWallet: boolean;
  deploymentId: string;
  chainId: number;
  rpcUrl: string;
  contractAddress: string;
  abiVersion: string;
  feeBps: number;
  disputeDepositBps: number;
  treasury: string;
  arbitrators: ArbitratorDto[];
  licenceTemplates: { exclusive: LicenceTemplateDto; nonExclusive: LicenceTemplateDto };
  durationLimits: {
    minSeconds: number;
    maxDeliverySeconds: number;
    maxReviewSeconds: number;
    maxArbitrationSeconds: number;
    maxFundingWindowSeconds: number;
  };
  durationDefaults: {
    fundingWindowSeconds: number;
    deliverySeconds: number;
    reviewSeconds: number;
    arbitrationSeconds: number;
  };
  fileLimits: {
    maxFinalFileBytes: number;
    maxPreviewSourceBytes: number;
    maxPreviewPixels: number;
    maxEvidenceBytes: number;
    storageQuotaBytes: number;
    maxDeliveryFiles: number;
    maxListingMedia: number;
    maxListingMediaBytes: number;
  };
  malwareScanner: MalwareScanner;
  contactEmail: string;
  sync: SyncStatusDto;
}

export interface HealthDto {
  live: true;
  ready: boolean;
  checks: { api: boolean; database: boolean; node: boolean; storage: boolean; indexer: boolean };
}
