import { TypedDataEncoder, verifyTypedData } from "ethers";
import { EIP712_NAME, EIP712_VERSION } from "../constants/index.ts";

// integers as base-10 strings
export interface OrderTermsJson {
  deploymentId: string;
  requestId: string;
  buyer: string;
  seller: string;
  briefHash: string;
  partyDetailsHash: string;
  licenceMode: number;
  licenceTemplateHash: string;
  priceWei: string;
  deliveryDuration: string;
  reviewDuration: string;
  arbitrationDuration: string;
  offerCreatedAt: string;
  fundingExpiry: string;
  arbitrator: string;
  treasury: string;
  feeBps: number;
  disputeDepositBps: number;
}

// field order must match OrderTermsHash.sol
export const ORDER_TERMS_TYPES = {
  OrderTerms: [
    { name: "deploymentId", type: "bytes32" },
    { name: "requestId", type: "bytes32" },
    { name: "buyer", type: "address" },
    { name: "seller", type: "address" },
    { name: "briefHash", type: "bytes32" },
    { name: "partyDetailsHash", type: "bytes32" },
    { name: "licenceMode", type: "uint8" },
    { name: "licenceTemplateHash", type: "bytes32" },
    { name: "priceWei", type: "uint256" },
    { name: "deliveryDuration", type: "uint64" },
    { name: "reviewDuration", type: "uint64" },
    { name: "arbitrationDuration", type: "uint64" },
    { name: "offerCreatedAt", type: "uint64" },
    { name: "fundingExpiry", type: "uint64" },
    { name: "arbitrator", type: "address" },
    { name: "treasury", type: "address" },
    { name: "feeBps", type: "uint16" },
    { name: "disputeDepositBps", type: "uint16" },
  ],
};
export const ORDER_TERMS_PRIMARY_TYPE = "OrderTerms";

export interface TypedDataDomainJson {
  name: string;
  version: string;
  chainId: number;
  verifyingContract: string;
}

export function buildDomain(chainId: number, verifyingContract: string): TypedDataDomainJson {
  return { name: EIP712_NAME, version: EIP712_VERSION, chainId, verifyingContract };
}

// the api calls this the offer hash
export function hashOrderTerms(domain: TypedDataDomainJson, terms: OrderTermsJson): string {
  return TypedDataEncoder.hash(domain, ORDER_TERMS_TYPES, terms);
}

export function recoverOrderTermsSigner(
  domain: TypedDataDomainJson,
  terms: OrderTermsJson,
  signature: string,
): string {
  return verifyTypedData(domain, ORDER_TERMS_TYPES, terms, signature);
}

// not signed
export interface ProductTermsJson {
  productId: string;
  creator: string;
  contentHash: string;
  previewHash: string;
  manifestHash: string;
  metadataHash: string;
  sourceOrderKey: string;
  priceWei: string;
  licenceTemplateHash: string;
}
