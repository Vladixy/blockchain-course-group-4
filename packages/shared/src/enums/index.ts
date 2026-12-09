export const LICENCE_MODES = ["EXCLUSIVE", "RESALE_PERMITTED"] as const;
export type LicenceMode = (typeof LICENCE_MODES)[number];
// contract enum value
export const LICENCE_MODE_INDEX: Record<LicenceMode, number> = {
  EXCLUSIVE: 0,
  RESALE_PERMITTED: 1,
};

export const CHAIN_ORDER_STATES = ["NONE", "FUNDED", "SUBMITTED", "DISPUTED", "SETTLED"] as const;
export type ChainOrderState = (typeof CHAIN_ORDER_STATES)[number];

export const SETTLEMENT_OUTCOMES = [
  "NONE",
  "ACCEPTED",
  "REVIEW_TIMEOUT",
  "NON_DELIVERY_REFUND",
  "ARBITRATED",
  "ARBITRATION_TIMEOUT",
] as const;
export type SettlementOutcome = (typeof SETTLEMENT_OUTCOMES)[number];

// signature states are derived, never stored
export const STORED_REQUEST_STATES = ["REQUESTED", "OFFERED", "REJECTED", "CANCELLED", "EXPIRED"] as const;
export type StoredRequestState = (typeof STORED_REQUEST_STATES)[number];

export const AGREEMENT_STATES = [
  "REQUESTED",
  "OFFERED",
  "PARTIALLY_SIGNED",
  "READY_TO_FUND",
  "REJECTED",
  "CANCELLED",
  "EXPIRED",
] as const;
export type AgreementState = (typeof AGREEMENT_STATES)[number];

// agreement state before funding, chain state after
export type OrderDisplayState = AgreementState | Exclude<ChainOrderState, "NONE">;

export const ORDER_ROLES = ["BUYER", "SELLER", "ARBITRATOR"] as const;
export type OrderRole = (typeof ORDER_ROLES)[number];

export const SIGNER_ROLES = ["BUYER", "SELLER"] as const;
export type SignerRole = (typeof SIGNER_ROLES)[number];

export const LISTING_STATUSES = ["DRAFT", "ACTIVE", "INACTIVE"] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const PRODUCT_SOURCE_TYPES = ["READY", "COMMISSION"] as const;
export type ProductSourceType = (typeof PRODUCT_SOURCE_TYPES)[number];

export const PRODUCT_STATUSES = ["DRAFT", "PUBLISHED"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const DISPUTE_STATUSES = ["DRAFT", "ACTIVE", "RESOLVED", "TIMED_OUT", "ABANDONED"] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

// MEDIA: public listing images/videos, stored re-encoded and unencrypted
export const FILE_PURPOSES = ["FINAL", "PREVIEW", "EVIDENCE", "MEDIA"] as const;
export type FilePurpose = (typeof FILE_PURPOSES)[number];

// AUTO: made by the server from the delivered image/video; CUSTOM: from an example image the seller chose
export const PREVIEW_MODES = ["AUTO", "CUSTOM", "NONE"] as const;
export type PreviewMode = (typeof PREVIEW_MODES)[number];

export const MEDIA_KINDS = ["IMAGE", "VIDEO"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const CHECK_CODES = [
  "FILE_MISSING",
  "UNEXPECTED_TYPE",
  "ARCHIVE_BOMB",
  "MALWARE",
  "NOT_SCANNED",
  "NO_PREVIEW",
] as const;
export type CheckCode = (typeof CHECK_CODES)[number];

export const CHECK_MESSAGES: Record<CheckCode, string> = {
  FILE_MISSING: "It seems no file was uploaded: nothing the seller uploaded matches the hash on-chain.",
  UNEXPECTED_TYPE:
    "Unexpected file type: not a common image, video, PDF, or ZIP, or the content does not match the extension.",
  ARCHIVE_BOMB: "Possible archive bomb: the ZIP declares an extreme number of entries or uncompressed size.",
  MALWARE: "Possible malware: the scanner flagged this file.",
  NOT_SCANNED: "Not scanned: no malware scan result is available for this file.",
  NO_PREVIEW:
    "No preview: the seller chose no preview, or the preview source was not a valid image or video.",
};

export const REPORT_TARGET_TYPES = ["LISTING", "PRODUCT"] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_CATEGORIES = ["COPYRIGHT", "FRAUD", "OFFENSIVE", "SPAM", "OTHER"] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_STATUSES = ["OPEN", "ACTIONED"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const MODERATION_ACTIONS = ["HIDE", "UNHIDE"] as const;
export type ModerationActionKind = (typeof MODERATION_ACTIONS)[number];

export const MALWARE_SCANNERS = ["defender", "clamav", "none"] as const;
export type MalwareScanner = (typeof MALWARE_SCANNERS)[number];

export const LICENCE_KINDS = ["ORDER", "PRODUCT"] as const;
export type LicenceKind = (typeof LICENCE_KINDS)[number];

// never shown by colour alone
export type StateTone = "neutral" | "ok" | "warn" | "danger";
export const STATE_LABELS: Record<string, { label: string; tone: StateTone }> = {
  REQUESTED: { label: "REQUESTED", tone: "neutral" },
  OFFERED: { label: "OFFERED", tone: "neutral" },
  PARTIALLY_SIGNED: { label: "PARTIALLY SIGNED", tone: "warn" },
  READY_TO_FUND: { label: "READY TO FUND", tone: "warn" },
  REJECTED: { label: "REJECTED", tone: "danger" },
  CANCELLED: { label: "CANCELLED", tone: "danger" },
  EXPIRED: { label: "EXPIRED", tone: "danger" },
  FUNDED: { label: "FUNDED", tone: "warn" },
  SUBMITTED: { label: "SUBMITTED", tone: "warn" },
  DISPUTED: { label: "DISPUTED", tone: "danger" },
  SETTLED: { label: "SETTLED", tone: "ok" },
  DRAFT: { label: "DRAFT", tone: "neutral" },
  ACTIVE: { label: "ACTIVE", tone: "ok" },
  INACTIVE: { label: "INACTIVE", tone: "neutral" },
  HIDDEN: { label: "HIDDEN", tone: "danger" },
  PUBLISHED: { label: "PUBLISHED", tone: "ok" },
  RESOLVED: { label: "RESOLVED", tone: "ok" },
  TIMED_OUT: { label: "TIMED OUT", tone: "warn" },
  ABANDONED: { label: "ABANDONED", tone: "neutral" },
  OPEN: { label: "OPEN", tone: "warn" },
  ACTIONED: { label: "ACTIONED", tone: "ok" },
  OWNED: { label: "LICENCE HELD", tone: "ok" },
};

export const OUTCOME_LABELS: Record<SettlementOutcome, string> = {
  NONE: "Not settled",
  ACCEPTED: "Accepted by the buyer",
  REVIEW_TIMEOUT: "Settled after the review deadline",
  NON_DELIVERY_REFUND: "Refunded: no delivery",
  ARBITRATED: "Decided by the arbitrator",
  ARBITRATION_TIMEOUT: "Refunded: arbitration timed out",
};

export const LICENCE_MODE_LABELS: Record<LicenceMode, string> = {
  EXCLUSIVE: "Exclusive",
  RESALE_PERMITTED: "Resale permitted (non-exclusive)",
};
