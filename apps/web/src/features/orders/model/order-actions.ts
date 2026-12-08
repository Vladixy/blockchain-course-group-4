import { deriveAgreementState, orderActionStates } from "@group4/shared";
import type {
  AgreementState,
  OrderAction,
  OrderActionState,
  OrderDto,
  OrderRole,
} from "@group4/shared";

// never earlier than the server saw
export function effectiveTime(order: OrderDto, clockTime: number): number {
  return Math.max(order.chainTime, clockTime);
}

export function fundingExpiryOf(order: OrderDto): number | null {
  return order.offer === null ? null : Number(order.offer.terms.fundingExpiry);
}

// offers expire without a server update
export function liveAgreementState(order: OrderDto, time: number): AgreementState {
  const signed = order.offer?.signed ?? { buyer: false, seller: false };
  return deriveAgreementState(
    order.requestState,
    signed,
    order.invalidated,
    fundingExpiryOf(order),
    time,
  );
}

// agreement before funding, chain after
export function liveDisplayState(order: OrderDto, time: number): string {
  return order.chain === null ? liveAgreementState(order, time) : order.chain.state;
}

// ui only, server and contract decide; role: whose actions, default own
export function liveActionStates(
  order: OrderDto,
  time: number,
  role: OrderRole = order.role,
): OrderActionState[] {
  const chain = order.chain;
  return orderActionStates({
    role,
    agreementState: liveAgreementState(order, time),
    signed: order.offer?.signed ?? { buyer: false, seller: false },
    fundingExpiry: fundingExpiryOf(order),
    licenceMode: order.licenceMode,
    chain:
      chain === null
        ? null
        : {
            state: chain.state,
            deliveryDeadline: chain.deliveryDeadline,
            reviewDeadline: chain.reviewDeadline,
            arbitrationDeadline: chain.arbitrationDeadline,
            licenceGranted: chain.licenceGranted,
            productPublished: chain.productPublished,
          },
    hasReview: order.hasReview,
    chainTime: time,
  });
}

// missing action means hidden
export type ActionMap = Partial<Record<OrderAction, OrderActionState>>;

export function actionMap(states: OrderActionState[]): ActionMap {
  const map: ActionMap = {};
  for (const state of states) map[state.action] = state;
  return map;
}

// most urgent first; timeouts listed for the payee
const NEXT_STEPS: { action: OrderAction; label: string; roles: OrderDto["role"][] }[] = [
  { action: "SIGN_OFFER", label: "Sign the offer", roles: ["BUYER", "SELLER"] },
  { action: "FUND", label: "Fund the order", roles: ["BUYER"] },
  { action: "CREATE_OFFER", label: "Answer the request", roles: ["SELLER"] },
  { action: "SUBMIT_DELIVERY", label: "Deliver the work", roles: ["SELLER"] },
  { action: "ACCEPT_DELIVERY", label: "Review the delivery", roles: ["BUYER"] },
  { action: "CLAIM_NON_DELIVERY", label: "Claim the refund", roles: ["BUYER"] },
  { action: "SETTLE_AFTER_REVIEW", label: "Settle the order", roles: ["SELLER"] },
  { action: "CLAIM_ARBITRATION_TIMEOUT", label: "Claim the timeout refund", roles: ["BUYER"] },
];

// null when waiting on someone else
export function nextStep(
  order: OrderDto,
  states: OrderActionState[],
): { action: OrderAction; label: string } | null {
  const map = actionMap(states);
  for (const step of NEXT_STEPS) {
    if (map[step.action]?.enabled === true && step.roles.includes(order.role))
      return { action: step.action, label: step.label };
  }
  return null;
}

// someone else's move, most urgent first; same rules run for their role
const WAITING: { action: OrderAction; role: OrderRole; text: string }[] = [
  { action: "SIGN_OFFER", role: "BUYER", text: "Waiting for the buyer to sign" },
  { action: "SIGN_OFFER", role: "SELLER", text: "Waiting for the seller to sign" },
  { action: "FUND", role: "BUYER", text: "Waiting for the buyer to fund" },
  { action: "CREATE_OFFER", role: "SELLER", text: "Waiting for the seller to answer" },
  { action: "SUBMIT_DELIVERY", role: "SELLER", text: "Waiting for the seller to deliver" },
  { action: "ACCEPT_DELIVERY", role: "BUYER", text: "Waiting for the buyer to review" },
  { action: "RESOLVE_DISPUTE", role: "ARBITRATOR", text: "Waiting for the arbitrator to decide" },
  {
    action: "CLAIM_NON_DELIVERY",
    role: "BUYER",
    text: "Delivery deadline passed; the buyer can claim a refund",
  },
  {
    action: "SETTLE_AFTER_REVIEW",
    role: "SELLER",
    text: "Review window ended; the seller can settle",
  },
  {
    action: "CLAIM_ARBITRATION_TIMEOUT",
    role: "BUYER",
    text: "Arbitration deadline passed; the buyer can claim a refund",
  },
];

// whose move: own step first, else who the order waits on
export interface Turn {
  mine: boolean;
  text: string;
}

export function turnOf(order: OrderDto, time: number): Turn | null {
  const own = nextStep(order, liveActionStates(order, time));
  if (own !== null) return { mine: true, text: own.label };
  const maps = new Map<OrderRole, ActionMap>();
  for (const entry of WAITING) {
    if (entry.role === order.role) continue;
    let map = maps.get(entry.role);
    if (map === undefined) {
      map = actionMap(liveActionStates(order, time, entry.role));
      maps.set(entry.role, map);
    }
    if (map[entry.action]?.enabled === true) return { mine: false, text: entry.text };
  }
  return null;
}

// never two primary buttons
const PRIMARY_ORDER: OrderAction[] = [
  "SIGN_OFFER",
  "FUND",
  "CREATE_OFFER",
  "SUBMIT_DELIVERY",
  "ACCEPT_DELIVERY",
  "CLAIM_NON_DELIVERY",
  "SETTLE_AFTER_REVIEW",
  "UPLOAD_DELIVERY",
  "DOWNLOAD_FINAL",
];

export function primaryAction(states: OrderActionState[]): OrderAction | null {
  const map = actionMap(states);
  return PRIMARY_ORDER.find((action) => map[action]?.enabled === true) ?? null;
}

export interface NextDeadline {
  label: string;
  // unix seconds
  at: number;
  // request expiry runs on server time
  chainTime: boolean;
}

export function nextDeadline(order: OrderDto, time: number): NextDeadline | null {
  const chain = order.chain;
  if (chain !== null) {
    if (chain.state === "FUNDED")
      return { label: "Delivery due", at: chain.deliveryDeadline, chainTime: true };
    if (chain.state === "SUBMITTED" && chain.reviewDeadline !== null)
      return { label: "Review ends", at: chain.reviewDeadline, chainTime: true };
    if (chain.state === "DISPUTED" && chain.arbitrationDeadline !== null) {
      return { label: "Arbitration ends", at: chain.arbitrationDeadline, chainTime: true };
    }
    return null;
  }
  const state = liveAgreementState(order, time);
  if (state === "REQUESTED") {
    return {
      label: "Request expires",
      at: Math.floor(new Date(order.requestExpiresAt).getTime() / 1000),
      chainTime: false,
    };
  }
  const expiry = fundingExpiryOf(order);
  if (
    (state === "OFFERED" || state === "PARTIALLY_SIGNED" || state === "READY_TO_FUND") &&
    expiry !== null
  ) {
    return { label: "Funding expires", at: expiry, chainTime: true };
  }
  return null;
}

// chain after funding, offer before
export function priceOf(order: OrderDto): string | null {
  return order.chain?.priceWei ?? order.offer?.terms.priceWei ?? null;
}

export function counterpartyOf(order: OrderDto): { wallet: string; name: string } {
  return order.role === "SELLER"
    ? { wallet: order.buyerWallet, name: order.buyerName }
    : { wallet: order.sellerWallet, name: order.sellerName };
}

export function titleOf(order: OrderDto): string {
  return order.listing?.title ?? `Order ${order.orderKey.slice(0, 10)}`;
}

const TERMINAL = new Set(["REJECTED", "CANCELLED", "EXPIRED", "SETTLED"]);

export function isTerminal(order: OrderDto, time: number): boolean {
  return TERMINAL.has(liveDisplayState(order, time));
}

export function wasDisputed(order: OrderDto): boolean {
  return (
    order.chain?.state === "DISPUTED" ||
    order.events.some((event) => event.name === "DisputeOpened") ||
    order.dispute !== null
  );
}
