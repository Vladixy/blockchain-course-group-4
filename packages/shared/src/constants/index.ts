export const APP_NAME = "Group#4";
export const EIP712_NAME = "FreelanceMarketplace";
export const EIP712_VERSION = "1";
export const ABI_VERSION = "1";

export const FEE_BPS = 100;
export const DISPUTE_DEPOSIT_BPS = 50;
export const BPS_DENOMINATOR = 10_000;

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const DURATION_LIMITS = {
  minSeconds: 5 * MINUTE,
  maxDeliverySeconds: 30 * DAY,
  maxReviewSeconds: 7 * DAY,
  maxArbitrationSeconds: 7 * DAY,
  maxFundingWindowSeconds: 7 * DAY,
} as const;

export const DURATION_DEFAULTS = {
  fundingWindowSeconds: 24 * HOUR,
  deliverySeconds: 7 * DAY,
  reviewSeconds: 24 * HOUR,
  arbitrationSeconds: 48 * HOUR,
} as const;

export const REQUEST_EXPIRY_SECONDS = 7 * DAY;
export const CHALLENGE_TTL_SECONDS = 5 * MINUTE;
export const SESSION_TTL_SECONDS = 8 * HOUR;
export const IDEMPOTENCY_TTL_SECONDS = 24 * HOUR;

export const MAX_ARBITRATORS = 10;
export const MAX_UINT128 = (1n << 128n) - 1n;

export const TEXT_LIMITS = {
  displayName: 60,
  bio: 1000,
  legalName: 200,
  country: 100,
  email: 254,
  listingTitle: 120,
  listingDescription: 4000,
  brief: 8000,
  rejectReason: 1000,
  disputeReason: 4000,
  evidenceText: 4000,
  resolutionReason: 4000,
  productTitle: 120,
  productDescription: 4000,
  reviewText: 2000,
  reportReason: 2000,
  moderationReason: 1000,
} as const;

const MIB = 1024 * 1024;
export const FILE_LIMITS = {
  defaultMaxFinalFileBytes: 20 * MIB,
  hardCapFinalFileBytes: 80 * MIB,
  defaultStorageQuotaBytes: 1024 * MIB,
  maxPreviewSourceBytes: 5 * MIB,
  maxPreviewPixels: 20_000_000,
  // per delivery; each file has the final-file limit
  maxDeliveryFiles: 10,
  maxListingMedia: 12,
  maxListingMediaBytes: 20 * MIB,
  maxEvidenceBytes: 5 * MIB,
  uploadsPerHour: 20,
  zipMaxEntries: 10_000,
  zipMaxRatio: 100,
} as const;

export const PAGINATION = { defaultLimit: 20, maxLimit: 100 } as const;
export const INDEXER_MAX_LAG_BLOCKS = 5;
export const DEMO_FUNDING_ETH = "100";
export const PLATFORM_CONTACT_EMAIL = "group4-platform@example.org";

export const HEADERS = {
  csrf: "x-csrf-token",
  deployment: "x-deployment-id",
  idempotency: "idempotency-key",
  ifMatch: "if-match",
} as const;

export const ZERO_HASH = `0x${"00".repeat(32)}`;
export const ZERO_ADDRESS = `0x${"00".repeat(20)}`;

// remainder stays with the seller
export function feeOf(grossWei: bigint): bigint {
  return (grossWei * BigInt(FEE_BPS)) / BigInt(BPS_DENOMINATOR);
}

export function disputeDepositOf(priceWei: bigint): bigint {
  return (priceWei * BigInt(DISPUTE_DEPOSIT_BPS)) / BigInt(BPS_DENOMINATOR);
}
