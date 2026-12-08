import { BrowserProvider, JsonRpcProvider, Network, Wallet } from "ethers";
import type { Eip1193Provider, Signer } from "ethers";
import { reactive } from "vue";
import { DEMO_ACCOUNTS } from "@group4/shared/demo-accounts";
import type { DemoAccount, DemoAccountKey } from "@group4/shared/demo-accounts";
import { requireConfig } from "@/shared/config/runtime-config";

export interface WalletState {
  kind: "metamask" | "dev";
  // false when no wallet extension
  available: boolean;
  // lowercase, null when not connected
  address: string | null;
  chainId: number | null;
}

export const walletState = reactive<WalletState>({
  kind: "metamask",
  available: false,
  address: null,
  chainId: null,
});

const DEV_ACCOUNT_STORAGE = "g4:dev-account";

interface InjectedProvider extends Eip1193Provider {
  on?: (event: string, listener: (value: unknown) => void) => void;
}

let readProviderInstance: JsonRpcProvider | null = null;
let listening = false;

function injected(): InjectedProvider | null {
  // injected by extension, not in DOM types
  const candidate = (window as unknown as { ethereum?: InjectedProvider }).ethereum;
  return candidate ?? null;
}

// node or RPC gateway, never signs
export function readProvider(): JsonRpcProvider {
  if (readProviderInstance === null) {
    const config = requireConfig();
    const network = Network.from(config.chainId);
    readProviderInstance = new JsonRpcProvider(config.rpcUrl, network, {
      staticNetwork: network,
      batchMaxCount: 1,
      cacheTimeout: -1,
    });
  }
  return readProviderInstance;
}

function devAccount(): DemoAccount | null {
  const key = localStorage.getItem(DEV_ACCOUNT_STORAGE);
  return DEMO_ACCOUNTS.find((account) => account.key === key) ?? null;
}

export function devAccounts(): readonly DemoAccount[] {
  return DEMO_ACCOUNTS;
}

export function selectedDevAccount(): DemoAccountKey | null {
  return devAccount()?.key ?? null;
}

// dev wallet only
export function selectDevAccount(key: DemoAccountKey): void {
  localStorage.setItem(DEV_ACCOUNT_STORAGE, key);
  walletState.address = devAccount()?.address.toLowerCase() ?? null;
}

function firstAccount(value: unknown): string | null {
  return Array.isArray(value) && typeof value[0] === "string" ? value[0].toLowerCase() : null;
}

function listen(provider: InjectedProvider): void {
  if (listening || provider.on === undefined) return;
  listening = true;
  provider.on("accountsChanged", (accounts) => {
    walletState.address = firstAccount(accounts);
  });
  provider.on("chainChanged", (chainId) => {
    walletState.chainId = typeof chainId === "string" ? Number(chainId) : null;
  });
}

// no user prompt
export async function initWallet(): Promise<void> {
  const config = requireConfig();
  if (config.useDevWallet) {
    walletState.kind = "dev";
    walletState.available = true;
    walletState.chainId = config.chainId;
    walletState.address = devAccount()?.address.toLowerCase() ?? null;
    return;
  }
  walletState.kind = "metamask";
  const provider = injected();
  walletState.available = provider !== null;
  if (provider === null) return;
  listen(provider);
  walletState.address = firstAccount(await provider.request({ method: "eth_accounts" }));
  const chainId: unknown = await provider.request({ method: "eth_chainId" });
  walletState.chainId = typeof chainId === "string" ? Number(chainId) : null;
}

// metamask prompts on first use
export async function connectWallet(): Promise<string> {
  if (walletState.kind === "dev") {
    if (walletState.address === null) throw new Error("Choose a demo account first");
    return walletState.address;
  }
  const provider = injected();
  if (provider === null) throw new Error("MetaMask is not installed in this browser");
  listen(provider);
  const address = firstAccount(await provider.request({ method: "eth_requestAccounts" }));
  if (address === null) throw new Error("The wallet returned no account");
  walletState.address = address;
  return address;
}

const CHAIN_NOT_ADDED = 4902;

function errorCode(error: unknown): unknown {
  return typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
}

// adds the network to metamask if missing
export async function ensureChain(): Promise<void> {
  const config = requireConfig();
  if (walletState.kind === "dev") return;
  const provider = injected();
  if (provider === null) throw new Error("MetaMask is not installed in this browser");
  const chainId = `0x${config.chainId.toString(16)}`;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (error) {
    if (errorCode(error) !== CHAIN_NOT_ADDED) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: `Group#4 ${config.mode} demo`,
          rpcUrls: [config.rpcUrl],
          nativeCurrency: { name: "Test Ether", symbol: "ETH", decimals: 18 },
        },
      ],
    });
  }
  const current: unknown = await provider.request({ method: "eth_chainId" });
  walletState.chainId = typeof current === "string" ? Number(current) : null;
}

export async function getSigner(): Promise<Signer> {
  if (walletState.kind === "dev") {
    const account = devAccount();
    if (account === null) throw new Error("Choose a demo account first");
    return new Wallet(account.privateKey, readProvider());
  }
  const provider = injected();
  if (provider === null) throw new Error("MetaMask is not installed in this browser");
  return new BrowserProvider(provider, requireConfig().chainId).getSigner();
}

// account and chain match the session
export function walletMatches(sessionWallet: string | null): boolean {
  if (sessionWallet === null) return true;
  return walletState.address === sessionWallet && walletState.chainId === requireConfig().chainId;
}

// sign-in with ethereum
export async function signMessage(message: string): Promise<string> {
  return (await getSigner()).signMessage(message);
}

export interface TypedDataPayload {
  domain: { name: string; version: string; chainId: number; verifyingContract: string };
  types: Record<string, { name: string; type: string }[]>;
  // field values, described by types
  message: Record<string, unknown>;
}

// wallet shows the decoded fields
export async function signTypedData(payload: TypedDataPayload): Promise<string> {
  return (await getSigner()).signTypedData(payload.domain, payload.types, payload.message);
}

export function isUserRejection(error: unknown): boolean {
  const code = errorCode(error);
  return code === "ACTION_REJECTED" || code === 4001;
}
