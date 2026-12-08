import { readContract } from "@/shared/chain";
import type { TransactionRequest } from "@/shared/chain";

// withdrawable credit, read live
export async function readCredit(wallet: string): Promise<bigint> {
  return readContract().creditOf(wallet);
}

// moves whole credit, recipient is always caller
export function withdrawCall(recipient: string): Pick<TransactionRequest, "simulate" | "send"> {
  return {
    simulate: (contract) => contract.withdrawTo.staticCall(recipient),
    send: (contract) => contract.withdrawTo(recipient),
  };
}
