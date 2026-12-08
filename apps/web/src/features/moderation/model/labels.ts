import type { ReportCategory, ReportTargetType } from "@group4/shared";

export const CATEGORY_LABELS: Record<ReportCategory, string> = {
  COPYRIGHT: "Copyright or licence breach",
  FRAUD: "Fraud or scam",
  OFFENSIVE: "Offensive content",
  SPAM: "Spam",
  OTHER: "Other",
};

export const TARGET_LABELS: Record<ReportTargetType, string> = {
  LISTING: "Listing",
  PRODUCT: "Product",
};
