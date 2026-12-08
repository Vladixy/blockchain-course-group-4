import { feeOf } from "@group4/shared";

export interface Allocation {
  buyerRefundWei: bigint;
  sellerGrossWei: bigint;
  feeWei: bigint;
  sellerNetWei: bigint;
}

// null while incomplete
export function refundOf(
  split: string,
  partialRefundWei: string | null,
  priceWei: bigint,
): bigint | null {
  if (split === "FULL_REFUND") return priceWei;
  if (split === "FULL_PAYMENT") return 0n;
  if (split === "PARTIAL" && partialRefundWei !== null) return BigInt(partialRefundWei);
  return null;
}

// fee from seller side, rounded down
export function allocationOf(priceWei: bigint, buyerRefundWei: bigint): Allocation {
  const sellerGrossWei = priceWei - buyerRefundWei;
  const feeWei = feeOf(sellerGrossWei);
  return { buyerRefundWei, sellerGrossWei, feeWei, sellerNetWei: sellerGrossWei - feeWei };
}

// mirrors contract InvalidAllocation
export function allocationProblem(
  priceWei: bigint,
  buyerRefundWei: bigint,
  grantLicence: boolean,
): string {
  if (buyerRefundWei < 0n || buyerRefundWei > priceWei)
    return "The buyer refund must lie between zero and the order price.";
  if (grantLicence && buyerRefundWei === priceWei)
    return "A full refund cannot grant a licence: granting one needs a payment to the seller.";
  return "";
}
