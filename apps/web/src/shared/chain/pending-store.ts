import { ref } from "vue";
import { requireConfig } from "@/shared/config/runtime-config";
import { readProvider } from "./wallet";

// survives tab close, per deployment and wallet
export interface PendingTransaction {
  hash: string;
  label: string;
  sentAt: number;
  // set after a resume
  outcome?: "mined" | "reverted";
}

export const pendingTransactions = ref<PendingTransaction[]>([]);

let currentWallet: string | null = null;

function storageKey(wallet: string): string {
  return `g4:pending:${requireConfig().deploymentId}:${wallet}`;
}

function persist(): void {
  if (currentWallet === null) return;
  const open = pendingTransactions.value.filter((entry) => entry.outcome === undefined);
  localStorage.setItem(storageKey(currentWallet), JSON.stringify(open));
}

function isEntry(value: unknown): value is PendingTransaction {
  return (
    typeof value === "object" &&
    value !== null &&
    "hash" in value &&
    typeof value.hash === "string" &&
    "label" in value &&
    typeof value.label === "string" &&
    "sentAt" in value &&
    typeof value.sentAt === "number"
  );
}

function load(wallet: string): PendingTransaction[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(wallet)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    return [];
  }
}

export function rememberPending(hash: string, label: string): void {
  pendingTransactions.value = [
    ...pendingTransactions.value.filter((entry) => entry.hash !== hash),
    { hash, label, sentAt: Date.now() },
  ];
  persist();
}

export function forgetPending(hash: string): void {
  pendingTransactions.value = pendingTransactions.value.filter((entry) => entry.hash !== hash);
  persist();
}

// settles entries that already have a receipt
export async function resumePending(wallet: string | null): Promise<void> {
  currentWallet = wallet;
  pendingTransactions.value = wallet === null ? [] : load(wallet);
  for (const entry of [...pendingTransactions.value]) {
    try {
      const receipt = await readProvider().getTransactionReceipt(entry.hash);
      if (receipt === null) continue;
      entry.outcome = receipt.status === 1 ? "mined" : "reverted";
      pendingTransactions.value = [...pendingTransactions.value];
      persist();
    } catch {
      // node unreachable, retried next time
    }
  }
}
