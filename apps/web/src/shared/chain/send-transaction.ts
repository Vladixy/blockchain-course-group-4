import { isError } from "ethers";
import type { ContractTransactionResponse } from "ethers";
import { computed, ref } from "vue";
import type { ComputedRef, Ref } from "vue";
import { requireConfig } from "@/shared/config/runtime-config";
import { describeRevert, writeContract } from "./contract";
import type { Marketplace } from "./contract";
import { forgetPending, rememberPending } from "./pending-store";
import { connectWallet, ensureChain, isUserRejection, walletState } from "./wallet";

// only "mined" means it happened
export type TransactionStage =
  | "idle"
  | "checking"
  | "requested"
  | "rejected"
  | "sent"
  | "mined"
  | "reverted"
  | "replaced"
  | "uncertain";

export interface TransactionState {
  stage: TransactionStage;
  // user-facing, e.g. "Fund the order"
  label: string;
  hash: string | null;
  blockNumber: number | null;
  message: string;
}

export interface MinedTransaction {
  hash: string;
  blockNumber: number;
}

export interface TransactionRequest {
  label: string;
  // refused if another wallet is connected
  expectedWallet: string | null;
  // static call, shows revert reason early
  simulate: (contract: Marketplace) => Promise<unknown>;
  send: (contract: Marketplace) => Promise<ContractTransactionResponse>;
}

const WAIT_TIMEOUT_MS = 120_000;
const IDLE: TransactionState = {
  stage: "idle",
  label: "",
  hash: null,
  blockNumber: null,
  message: "",
};

export interface TransactionRunner {
  state: Ref<TransactionState>;
  // disable submit while true
  busy: ComputedRef<boolean>;
  run: (request: TransactionRequest) => Promise<MinedTransaction | null>;
  reset: () => void;
}

// null unless mined, never calls the API
export function useTransaction(): TransactionRunner {
  const state = ref<TransactionState>({ ...IDLE });
  const busy = computed(() => ["checking", "requested", "sent"].includes(state.value.stage));

  const set = (patch: Partial<TransactionState>) => {
    state.value = { ...state.value, ...patch };
  };

  async function run(request: TransactionRequest): Promise<MinedTransaction | null> {
    if (busy.value) return null;
    state.value = { ...IDLE, stage: "checking", label: request.label };

    try {
      const address = await connectWallet();
      if (request.expectedWallet !== null && address !== request.expectedWallet) {
        set({
          stage: "rejected",
          message:
            "The wallet's account is not the one you are logged in with. Switch the account in the wallet, or log in again.",
        });
        return null;
      }
      if (walletState.chainId !== requireConfig().chainId) await ensureChain();
    } catch (error) {
      const message = isUserRejection(error)
        ? "You declined the wallet request."
        : error instanceof Error
          ? error.message
          : "The wallet is not available.";
      set({ stage: "rejected", message });
      return null;
    }

    // surface reverts before the wallet prompt
    try {
      // static call from the user's own address
      await request.simulate(await writeContract());
    } catch (error) {
      if (isError(error, "CALL_EXCEPTION") || isError(error, "INSUFFICIENT_FUNDS")) {
        set({ stage: "reverted", message: describeRevert(error) });
        return null;
      }
      // simulation could not run, send will tell
    }

    let response: ContractTransactionResponse;
    try {
      set({ stage: "requested", message: "Confirm in your wallet." });
      response = await request.send(await writeContract());
    } catch (error) {
      if (isUserRejection(error))
        set({
          stage: "rejected",
          message: "You declined the transaction in the wallet. Nothing was sent.",
        });
      else if (isError(error, "CALL_EXCEPTION") || isError(error, "INSUFFICIENT_FUNDS"))
        set({ stage: "reverted", message: describeRevert(error) });
      else
        set({
          stage: "uncertain",
          message:
            "The wallet did not confirm that the transaction was sent. Check the wallet's activity before trying again.",
        });
      return null;
    }

    rememberPending(response.hash, request.label);
    set({ stage: "sent", hash: response.hash, message: "Sent. Waiting for the block." });
    return waitFor(response, request.label);
  }

  async function waitFor(
    response: ContractTransactionResponse,
    label: string,
  ): Promise<MinedTransaction | null> {
    try {
      const receipt = await response.wait(1, WAIT_TIMEOUT_MS);
      if (receipt === null) throw new Error("no receipt");
      forgetPending(response.hash);
      set({ stage: "mined", blockNumber: receipt.blockNumber, message: "Confirmed in a block." });
      return { hash: receipt.hash, blockNumber: receipt.blockNumber };
    } catch (error) {
      if (isError(error, "TRANSACTION_REPLACED")) {
        forgetPending(response.hash);
        // "repriced" means same tx sped up
        if (error.reason === "repriced" && error.receipt.status === 1) {
          set({
            stage: "mined",
            hash: error.receipt.hash,
            blockNumber: error.receipt.blockNumber,
            message: "Confirmed in a block (sped up in the wallet).",
          });
          return { hash: error.receipt.hash, blockNumber: error.receipt.blockNumber };
        }
        set({
          stage: "replaced",
          hash: error.replacement.hash,
          message: `"${label}" was cancelled or replaced in the wallet. It did not happen.`,
        });
        return null;
      }
      if (isError(error, "CALL_EXCEPTION")) {
        forgetPending(response.hash);
        set({
          stage: "reverted",
          message: `The transaction was mined but reverted. ${describeRevert(error)}`,
        });
        return null;
      }
      set({
        stage: "uncertain",
        message:
          "No receipt yet. The transaction may still be mined; it is kept under pending transactions and checked again when you reload.",
      });
      return null;
    }
  }

  return {
    state,
    busy,
    run,
    reset: () => {
      state.value = { ...IDLE };
    },
  };
}
