import {
  DISPUTE_DEPOSIT_BPS,
  EXCLUSIVE_TEMPLATE,
  FEE_BPS,
  NON_EXCLUSIVE_TEMPLATE,
  buildDomain,
  type TypedDataDomainJson,
} from "@group4/shared";
import type { FreelanceMarketplace } from "../../types/ethers-contracts/index.ts";
import { ethers, networkHelpers, type Signer } from "./connection.ts";
import { randomHash } from "./constants.ts";

export interface MarketplaceConfigInput {
  deploymentId: string;
  treasury: string;
  feeBps: number;
  disputeDepositBps: number;
  exclusiveTemplateHash: string;
  nonExclusiveTemplateHash: string;
}

export function defaultConfig(deploymentId: string, treasury: string): MarketplaceConfigInput {
  return {
    deploymentId,
    treasury,
    feeBps: FEE_BPS,
    disputeDepositBps: DISPUTE_DEPOSIT_BPS,
    exclusiveTemplateHash: EXCLUSIVE_TEMPLATE.hash,
    nonExclusiveTemplateHash: NON_EXCLUSIVE_TEMPLATE.hash,
  };
}

export async function deployMarketplace(
  config: MarketplaceConfigInput,
  arbitrators: string[],
): Promise<FreelanceMarketplace> {
  const deployed = await ethers.deployContract("FreelanceMarketplace", [config, arbitrators]);
  await deployed.waitForDeployment();
  // The generated hardhat-ethers overloads do not resolve under pnpm's strict layout, so
  // deployContract returns the generic Contract; the artifact deployed is this exact type.
  return deployed as unknown as FreelanceMarketplace;
}

export async function domainOf(marketplace: FreelanceMarketplace): Promise<TypedDataDomainJson> {
  const { chainId } = await ethers.provider.getNetwork();
  return buildDomain(Number(chainId), await marketplace.getAddress());
}

export interface Fixture {
  marketplace: FreelanceMarketplace;
  address: string;
  deploymentId: string;
  domain: TypedDataDomainJson;
  /** Treasury and also the first approved arbitrator, like the admin demo account. */
  admin: Signer;
  /** A second approved arbitrator independent of the treasury. */
  arbitrator2: Signer;
  buyer: Signer;
  seller: Signer;
  buyer2: Signer;
  stranger: Signer;
  /** Every externally owned account a test can act with, for credit sums. */
  actors: Signer[];
}

export async function deployFixture(): Promise<Fixture> {
  const [admin, arbitrator2, buyer, seller, buyer2, stranger] = await ethers.getSigners();
  if (!admin || !arbitrator2 || !buyer || !seller || !buyer2 || !stranger) {
    throw new Error("The test network needs at least six accounts");
  }
  const deploymentId = randomHash();
  const marketplace = await deployMarketplace(defaultConfig(deploymentId, admin.address), [
    admin.address,
    arbitrator2.address,
  ]);
  return {
    marketplace,
    address: await marketplace.getAddress(),
    deploymentId,
    domain: await domainOf(marketplace),
    admin,
    arbitrator2,
    buyer,
    seller,
    buyer2,
    stranger,
    actors: [admin, arbitrator2, buyer, seller, buyer2, stranger],
  };
}

export async function loadMarketplace(): Promise<Fixture> {
  return networkHelpers.loadFixture(deployFixture);
}
