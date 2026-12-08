import {
  combinePartyDetailsHashes,
  hashCanonicalText,
  hashOrderTerms,
  LICENCE_MODE_INDEX,
  templateForMode,
} from "@group4/shared";
import type { ConfigDto, OrderDto, SigningPayloadDto } from "@group4/shared";

export interface PayloadCheck {
  label: string;
  ok: boolean;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// check locally before the wallet signs
export function checkSigningPayload(
  payload: SigningPayloadDto,
  order: OrderDto,
  config: ConfigDto,
): PayloadCheck[] {
  const { domain, message } = payload.typedData;
  const ownHash = order.role === "BUYER" ? payload.buyerDetailsHash : payload.sellerDetailsHash;
  const template = templateForMode(order.licenceMode);
  return [
    {
      label: "Offer hash equals the EIP-712 digest of these terms",
      ok: same(hashOrderTerms(domain, message), payload.offerHash),
    },
    {
      label: "Domain names this chain and contract",
      ok:
        domain.chainId === config.chainId && same(domain.verifyingContract, config.contractAddress),
    },
    { label: "Terms name this deployment", ok: same(message.deploymentId, config.deploymentId) },
    {
      label: "Buyer and seller are this order's parties",
      ok: same(message.buyer, order.buyerWallet) && same(message.seller, order.sellerWallet),
    },
    { label: "Request ID is this order's", ok: same(message.requestId, order.requestId) },
    {
      label: "Brief hash matches the brief shown",
      ok:
        same(hashCanonicalText(payload.briefCanonical), payload.briefHash) &&
        same(payload.briefHash, message.briefHash),
    },
    {
      label: "Party details hash combines both parties' hashes",
      ok:
        same(
          combinePartyDetailsHashes(payload.buyerDetailsHash, payload.sellerDetailsHash),
          payload.partyDetailsHash,
        ) && same(payload.partyDetailsHash, message.partyDetailsHash),
    },
    {
      label: "Your own details match your hash",
      ok: same(hashCanonicalText(payload.ownDetailsCanonical), ownHash),
    },
    {
      label: "Licence mode and template are the requested ones",
      ok:
        message.licenceMode === LICENCE_MODE_INDEX[order.licenceMode] &&
        same(message.licenceTemplateHash, template.hash),
    },
    {
      label: "Fee, deposit, and treasury are the deployment's",
      ok:
        message.feeBps === config.feeBps &&
        message.disputeDepositBps === config.disputeDepositBps &&
        same(message.treasury, config.treasury),
    },
    {
      label: "Arbitrator is on the buyer's shortlist",
      ok: order.acceptedArbitrators.some((address) => same(address, message.arbitrator)),
    },
  ];
}

export function ownDetailsOf(payload: SigningPayloadDto): { label: string; value: string }[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload.ownDetailsCanonical);
  } catch {
    return [];
  }
  if (typeof parsed !== "object" || parsed === null) return [];
  const names: Record<string, string> = {
    legalName: "Legal name",
    country: "Country",
    contactEmail: "Contact email",
  };
  return Object.entries(parsed)
    .filter(([key, value]) => key in names && typeof value === "string")
    .map(([key, value]) => ({ label: names[key] ?? key, value: String(value) }));
}
