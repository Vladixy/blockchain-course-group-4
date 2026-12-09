import {
  CHAIN_ORDER_STATES,
  LICENCE_MODE_INDEX,
  SETTLEMENT_OUTCOMES,
  type ChainOrderState,
  type SettlementOutcome,
} from "@group4/shared";
import { ethers } from "./connection.ts";

/** Contract enum values as bigints, the type ethers decodes them to. */
export const MODE = {
  EXCLUSIVE: BigInt(LICENCE_MODE_INDEX.EXCLUSIVE),
  RESALE_PERMITTED: BigInt(LICENCE_MODE_INDEX.RESALE_PERMITTED),
} as const;

export function stateOf(name: ChainOrderState): bigint {
  return BigInt(CHAIN_ORDER_STATES.indexOf(name));
}

export function outcomeOf(name: SettlementOutcome): bigint {
  return BigInt(SETTLEMENT_OUTCOMES.indexOf(name));
}

export const STATE = {
  NONE: stateOf("NONE"),
  FUNDED: stateOf("FUNDED"),
  SUBMITTED: stateOf("SUBMITTED"),
  DISPUTED: stateOf("DISPUTED"),
  SETTLED: stateOf("SETTLED"),
} as const;

export const OUTCOME = {
  NONE: outcomeOf("NONE"),
  ACCEPTED: outcomeOf("ACCEPTED"),
  REVIEW_TIMEOUT: outcomeOf("REVIEW_TIMEOUT"),
  NON_DELIVERY_REFUND: outcomeOf("NON_DELIVERY_REFUND"),
  ARBITRATED: outcomeOf("ARBITRATED"),
  ARBITRATION_TIMEOUT: outcomeOf("ARBITRATION_TIMEOUT"),
} as const;

/** LicenceKind in the LicenceGranted event. */
export const LICENCE_KIND = { ORDER: 0n, PRODUCT: 1n } as const;

export const ZERO_ADDRESS = ethers.ZeroAddress;

export function randomHash(): string {
  return ethers.hexlify(ethers.randomBytes(32));
}

export const ONE_ETHER = 10n ** 18n;
