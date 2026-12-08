import type {
  AgreementState,
  ChainOrderState,
  LicenceMode,
  OrderRole,
  StoredRequestState,
} from "../enums/index.ts";

// contract and api services stay the authority
export const ORDER_ACTIONS = [
  "CANCEL_REQUEST",
  "REJECT_REQUEST",
  "CREATE_OFFER",
  "SIGN_OFFER",
  "INVALIDATE_OFFER",
  "FUND",
  "UPLOAD_DELIVERY",
  "SUBMIT_DELIVERY",
  "CLAIM_NON_DELIVERY",
  "ACCEPT_DELIVERY",
  "OPEN_DISPUTE",
  "SETTLE_AFTER_REVIEW",
  "ADD_EVIDENCE",
  "RESOLVE_DISPUTE",
  "CLAIM_ARBITRATION_TIMEOUT",
  "REVIEW",
  "DOWNLOAD_FINAL",
  "PUBLISH_RESALE",
] as const;
export type OrderAction = (typeof ORDER_ACTIONS)[number];

export interface OrderActionState {
  action: OrderAction;
  enabled: boolean;
  // empty when enabled
  reason: string;
}

export interface OrderActionContext {
  role: OrderRole | "OTHER";
  agreementState: AgreementState;
  signed: { buyer: boolean; seller: boolean };
  fundingExpiry: number | null;
  licenceMode: LicenceMode;
  chain: {
    state: Exclude<ChainOrderState, "NONE">;
    deliveryDeadline: number;
    reviewDeadline: number | null;
    arbitrationDeadline: number | null;
    licenceGranted: boolean;
    productPublished: boolean;
  } | null;
  hasReview: boolean;
  // latest block timestamp, unix seconds
  chainTime: number;
}

const on = (action: OrderAction): OrderActionState => ({ action, enabled: true, reason: "" });
const off = (action: OrderAction, reason: string): OrderActionState => ({
  action,
  enabled: false,
  reason,
});
const when = (action: OrderAction, enabled: boolean, reason: string): OrderActionState =>
  enabled ? on(action) : off(action, reason);

function agreementActions(ctx: OrderActionContext): OrderActionState[] {
  const isBuyer = ctx.role === "BUYER";
  const isSeller = ctx.role === "SELLER";
  if (ctx.agreementState === "REQUESTED") {
    if (isBuyer) return [on("CANCEL_REQUEST")];
    if (isSeller) return [on("CREATE_OFFER"), on("REJECT_REQUEST")];
    return [];
  }
  const offerOpen =
    ctx.agreementState === "OFFERED" ||
    ctx.agreementState === "PARTIALLY_SIGNED" ||
    ctx.agreementState === "READY_TO_FUND";
  if (!offerOpen || !(isBuyer || isSeller)) return [];
  if (ctx.fundingExpiry !== null && ctx.chainTime > ctx.fundingExpiry) return [];

  const actions: OrderActionState[] = [];
  const ownSigned = isBuyer ? ctx.signed.buyer : ctx.signed.seller;
  if (!ownSigned) actions.push(on("SIGN_OFFER"));
  if (isBuyer) {
    actions.push(
      when(
        "FUND",
        ctx.signed.buyer && ctx.signed.seller,
        "Available once both parties have signed",
      ),
    );
  }
  actions.push(on("INVALIDATE_OFFER"));
  return actions;
}

function fundedActions(ctx: OrderActionContext, chain: NonNullable<OrderActionContext["chain"]>) {
  const isBuyer = ctx.role === "BUYER";
  const isSeller = ctx.role === "SELLER";
  const isParty = isBuyer || isSeller;
  const t = ctx.chainTime;
  const actions: OrderActionState[] = [];

  if (chain.state === "FUNDED") {
    const timely = t <= chain.deliveryDeadline;
    if (isSeller) {
      actions.push(when("UPLOAD_DELIVERY", timely, "The delivery deadline has passed"));
      actions.push(when("SUBMIT_DELIVERY", timely, "The delivery deadline has passed"));
    }
    actions.push(when("CLAIM_NON_DELIVERY", !timely, "Available after the delivery deadline"));
  } else if (chain.state === "SUBMITTED") {
    const timely = chain.reviewDeadline !== null && t <= chain.reviewDeadline;
    if (isBuyer) {
      actions.push(when("ACCEPT_DELIVERY", timely, "The review deadline has passed"));
      actions.push(when("OPEN_DISPUTE", timely, "The review deadline has passed"));
    }
    // file may follow an already submitted hash
    if (isSeller) actions.push(on("UPLOAD_DELIVERY"));
    actions.push(when("SETTLE_AFTER_REVIEW", !timely, "Available after the review deadline"));
  } else if (chain.state === "DISPUTED") {
    const timely = chain.arbitrationDeadline !== null && t <= chain.arbitrationDeadline;
    if (isParty) actions.push(when("ADD_EVIDENCE", timely, "The arbitration deadline has passed"));
    if (ctx.role === "ARBITRATOR") {
      actions.push(when("RESOLVE_DISPUTE", timely, "The arbitration deadline has passed"));
    }
    actions.push(
      when("CLAIM_ARBITRATION_TIMEOUT", !timely, "Available after the arbitration deadline"),
    );
  } else {
    if (isBuyer) {
      if (!ctx.hasReview) actions.push(on("REVIEW"));
      actions.push(
        when("DOWNLOAD_FINAL", chain.licenceGranted, "No licence was granted for this order"),
      );
    }
    if (isSeller && ctx.licenceMode === "RESALE_PERMITTED") {
      if (!chain.licenceGranted) {
        actions.push(off("PUBLISH_RESALE", "Resale needs an order settled with a licence"));
      } else {
        actions.push(
          when("PUBLISH_RESALE", !chain.productPublished, "Already published for resale"),
        );
      }
    }
  }
  return actions;
}

export function orderActionStates(ctx: OrderActionContext): OrderActionState[] {
  return ctx.chain === null ? agreementActions(ctx) : fundedActions(ctx, ctx.chain);
}

export function allowedOrderActions(ctx: OrderActionContext): OrderAction[] {
  return orderActionStates(ctx)
    .filter((state) => state.enabled)
    .map((state) => state.action);
}

// signature states never stored
export function deriveAgreementState(
  stored: StoredRequestState,
  signed: { buyer: boolean; seller: boolean },
  invalidated: boolean,
  fundingExpiry: number | null,
  chainTime: number,
): AgreementState {
  if (stored !== "OFFERED") return stored;
  if (invalidated) return "CANCELLED";
  if (fundingExpiry !== null && chainTime > fundingExpiry) return "EXPIRED";
  const count = Number(signed.buyer) + Number(signed.seller);
  if (count === 2) return "READY_TO_FUND";
  return count === 1 ? "PARTIALLY_SIGNED" : "OFFERED";
}
