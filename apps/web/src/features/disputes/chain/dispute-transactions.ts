import type { TransactionRequest } from "@/shared/chain";

export function openDisputeTransaction(
  expectedWallet: string | null,
  orderKey: string,
  reasonHash: string,
  depositWei: bigint,
): TransactionRequest {
  return {
    label: "Open the dispute",
    expectedWallet,
    simulate: (contract) =>
      contract.openDispute.staticCall(orderKey, reasonHash, { value: depositWei }),
    send: (contract) => contract.openDispute(orderKey, reasonHash, { value: depositWei }),
  };
}

export function resolveDisputeTransaction(
  expectedWallet: string | null,
  orderKey: string,
  buyerRefundWei: bigint,
  grantLicence: boolean,
  resolutionHash: string,
): TransactionRequest {
  return {
    label: "Resolve the dispute",
    expectedWallet,
    simulate: (contract) =>
      contract.resolveDispute.staticCall(orderKey, buyerRefundWei, grantLicence, resolutionHash),
    send: (contract) =>
      contract.resolveDispute(orderKey, buyerRefundWei, grantLicence, resolutionHash),
  };
}

export function claimArbitrationTimeoutTransaction(
  expectedWallet: string | null,
  orderKey: string,
): TransactionRequest {
  return {
    label: "Claim the arbitration timeout",
    expectedWallet,
    simulate: (contract) => contract.claimArbitrationTimeout.staticCall(orderKey),
    send: (contract) => contract.claimArbitrationTimeout(orderKey),
  };
}
