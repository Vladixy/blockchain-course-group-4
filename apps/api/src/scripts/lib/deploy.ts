import { ContractFactory, parseEther } from "ethers";
import type { JsonRpcProvider } from "ethers";
import {
  ABI_VERSION,
  DEMO_FUNDING_ETH,
  DISPUTE_DEPOSIT_BPS,
  EXCLUSIVE_TEMPLATE,
  FEE_BPS,
  NON_EXCLUSIVE_TEMPLATE,
} from "@group4/shared";
import { MARKETPLACE_ABI } from "@group4/shared/abi/marketplace-abi";
import { MARKETPLACE_BYTECODE } from "@group4/shared/abi/marketplace-bytecode";
import { DEMO_ACCOUNTS, DEMO_ARBITRATORS, DEMO_TREASURY } from "@group4/shared/demo-accounts";
import type { DeploymentManifest } from "../../config/manifest.ts";

// unlocked node account, operator-only, no key held
const OPERATOR_ACCOUNT_INDEX = 0;

export async function sendDeployment(
  provider: JsonRpcProvider,
  deploymentId: string,
): Promise<string> {
  const operator = await provider.getSigner(OPERATOR_ACCOUNT_INDEX);
  const factory = new ContractFactory(MARKETPLACE_ABI, MARKETPLACE_BYTECODE, operator);
  const contract = await factory.deploy(
    {
      deploymentId,
      treasury: DEMO_TREASURY,
      feeBps: FEE_BPS,
      disputeDepositBps: DISPUTE_DEPOSIT_BPS,
      exclusiveTemplateHash: EXCLUSIVE_TEMPLATE.hash,
      nonExclusiveTemplateHash: NON_EXCLUSIVE_TEMPLATE.hash,
    },
    [...DEMO_ARBITRATORS],
  );
  const tx = contract.deploymentTransaction();
  if (tx === null) throw new Error("The deployment produced no transaction");
  return tx.hash;
}

export interface DeploymentResult {
  address: string;
  blockNumber: number;
  blockHash: string;
  genesisBlockHash: string;
}

export async function confirmDeployment(
  provider: JsonRpcProvider,
  txHash: string,
): Promise<DeploymentResult> {
  const receipt = await provider.waitForTransaction(txHash, 1, 60_000);
  if (receipt === null || receipt.status !== 1 || receipt.contractAddress === null) {
    throw new Error(`Deployment transaction ${txHash} did not succeed on this chain`);
  }
  const genesis = await provider.getBlock(0);
  if (genesis === null || genesis.hash === null) throw new Error("Cannot read the genesis block");
  return {
    address: receipt.contractAddress.toLowerCase(),
    blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash,
    genesisBlockHash: genesis.hash,
  };
}

// idempotent: funded accounts are skipped
export async function fundDemoAccounts(provider: JsonRpcProvider): Promise<number> {
  const operator = await provider.getSigner(OPERATOR_ACCOUNT_INDEX);
  let funded = 0;
  for (const account of DEMO_ACCOUNTS) {
    if ((await provider.getBalance(account.address)) > 0n) continue;
    const tx = await operator.sendTransaction({
      to: account.address,
      value: parseEther(DEMO_FUNDING_ETH),
    });
    await tx.wait();
    funded += 1;
  }
  return funded;
}

export function buildManifest(
  deploymentId: string,
  chainId: number,
  txHash: string,
  result: DeploymentResult,
): DeploymentManifest {
  return {
    deploymentId,
    chainId,
    genesisBlockHash: result.genesisBlockHash,
    deploymentBlock: result.blockNumber,
    deploymentBlockHash: result.blockHash,
    deploymentTxHash: txHash,
    contractAddress: result.address,
    abiVersion: ABI_VERSION,
    approvedArbitrators: DEMO_ARBITRATORS.map((address) => address.toLowerCase()),
    treasury: DEMO_TREASURY.toLowerCase(),
    feeBps: FEE_BPS,
    disputeDepositBps: DISPUTE_DEPOSIT_BPS,
    exclusiveTemplateHash: EXCLUSIVE_TEMPLATE.hash,
    nonExclusiveTemplateHash: NON_EXCLUSIVE_TEMPLATE.hash,
    createdAt: new Date().toISOString(),
  };
}
