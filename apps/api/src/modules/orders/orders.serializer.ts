import { allowedOrderActions, deriveAgreementState } from "@group4/shared";
import type {
  AgreementState,
  DisputeStatus,
  OfferDto,
  OrderActionContext,
  OrderChainDto,
  OrderDisplayState,
  OrderDto,
  OrderRole,
  OrderTermsJson,
  StoredRequestState,
} from "@group4/shared";
import type { ChainEventRow, OrderRow } from "./orders.repository.ts";

export interface OfferView {
  offerHash: string;
  terms: OrderTermsJson;
  signed: { buyer: boolean; seller: boolean };
  createdAt: Date;
}

export interface OrderViewInput {
  row: OrderRow;
  role: OrderRole;
  offer: OfferView | null;
  events: ChainEventRow[];
  dispute: { id: string; status: DisputeStatus } | null;
  hasReview: boolean;
  nameOf: (wallet: string) => string;
  chainTime: number;
  indexedBlock: number;
}

// expired before the db catches up
export function effectiveRequestState(row: OrderRow, now: Date = new Date()): StoredRequestState {
  if (row.request_state === "REQUESTED" && row.expires_at.getTime() <= now.getTime())
    return "EXPIRED";
  return row.request_state;
}

export function agreementStateOf(
  row: OrderRow,
  offer: OfferView | null,
  chainTime: number,
): AgreementState {
  const signed = offer?.signed ?? { buyer: false, seller: false };
  const expiry = offer === null ? null : Number(offer.terms.fundingExpiry);
  return deriveAgreementState(
    effectiveRequestState(row),
    signed,
    row.invalidated,
    expiry,
    chainTime,
  );
}

function chainOf(row: OrderRow): OrderChainDto | null {
  if (
    row.chain_state === null ||
    row.price_wei === null ||
    row.funded_at === null ||
    row.delivery_deadline === null
  ) {
    return null;
  }
  return {
    state: row.chain_state,
    priceWei: row.price_wei,
    arbitrator: row.arbitrator_wallet ?? "",
    fundedAt: row.funded_at,
    deliveryDeadline: row.delivery_deadline,
    reviewDeadline: row.review_deadline,
    arbitrationDeadline: row.arbitration_deadline,
    contentHash: row.content_hash,
    manifestHash: row.manifest_hash,
    outcome: row.outcome,
    buyerRefundWei: row.buyer_refund_wei,
    sellerCreditWei: row.seller_credit_wei,
    feeWei: row.fee_wei,
    licenceGranted: row.licence_granted,
    depositWei: row.deposit_wei,
    depositRecipient: row.deposit_recipient,
    settledAt: row.settled_at,
    productPublished: row.product_published,
  };
}

export function actionContextOf(input: OrderViewInput): OrderActionContext {
  const chain = chainOf(input.row);
  return {
    role: input.role,
    agreementState: agreementStateOf(input.row, input.offer, input.chainTime),
    signed: input.offer?.signed ?? { buyer: false, seller: false },
    fundingExpiry: input.offer === null ? null : Number(input.offer.terms.fundingExpiry),
    licenceMode: input.row.licence_mode,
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
    hasReview: input.hasReview,
    chainTime: input.chainTime,
  };
}

function briefTextOf(row: OrderRow): string | null {
  if (row.brief_canonical === null) return null;
  // built by buildBriefDocument
  const parsed = JSON.parse(row.brief_canonical) as { brief: string };
  return parsed.brief;
}

export function toOrderDto(input: OrderViewInput): OrderDto {
  const { row, offer } = input;
  const chain = chainOf(row);
  const agreementState = agreementStateOf(row, offer, input.chainTime);
  const displayState: OrderDisplayState = chain === null ? agreementState : chain.state;
  const offerDto: OfferDto | null =
    offer === null
      ? null
      : {
          offerHash: offer.offerHash,
          terms: offer.terms,
          signed: offer.signed,
          createdAt: offer.createdAt.toISOString(),
        };
  return {
    id: row.id,
    requestId: row.request_id,
    orderKey: row.order_key,
    buyerWallet: row.buyer_wallet,
    sellerWallet: row.seller_wallet,
    buyerName: input.nameOf(row.buyer_wallet),
    sellerName: input.nameOf(row.seller_wallet),
    role: input.role,
    listing:
      row.listing_id === null || row.listing_snapshot === null || row.listing_version === null
        ? null
        : { id: row.listing_id, title: row.listing_snapshot.title, version: row.listing_version },
    licenceMode: row.licence_mode,
    brief: briefTextOf(row),
    briefHash: row.brief_hash,
    acceptedArbitrators: row.accepted_arbitrators,
    displayState,
    requestState: effectiveRequestState(row),
    agreementState,
    // private to the parties
    rejectReason: input.role === "ARBITRATOR" ? null : row.reject_reason,
    createdAt: row.created_at.toISOString(),
    requestExpiresAt: row.expires_at.toISOString(),
    invalidated: row.invalidated,
    offer: offerDto,
    chain,
    events: input.events.map((event) => ({
      name: event.name,
      txHash: event.tx_hash,
      blockNumber: event.block_number,
      blockTime: event.block_time,
    })),
    dispute: input.dispute,
    hasReview: input.hasReview,
    metadataAvailable: row.metadata_available,
    allowedActions: allowedOrderActions(actionContextOf(input)),
    chainTime: input.chainTime,
    indexedBlock: input.indexedBlock,
  };
}
