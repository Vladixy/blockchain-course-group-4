import { randomBytes, randomUUID } from "node:crypto";
import {
  buildDomain,
  buildPartyDetailsDocument,
  combinePartyDetailsHashes,
  disputeDepositOf,
  DURATION_LIMITS,
  feeOf,
  hashOrderTerms,
  LICENCE_MODE_INDEX,
  ORDER_TERMS_PRIMARY_TYPE,
  ORDER_TERMS_TYPES,
  recoverOrderTermsSigner,
  templateForMode,
} from "@group4/shared";
import type {
  CreateOfferRequest,
  OrderTermsJson,
  SignatureResultDto,
  SigningPayloadDto,
  SubmitSignatureRequest,
  TypedDataDomainJson,
} from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { agreementStateOf, loadPartyOrder } from "../orders/orders.service.ts";
import type { OfferView } from "../orders/orders.serializer.ts";
import { currentLegalIdentity, displayNames } from "../profiles/profiles.service.ts";
import { lockOpenRequest } from "../requests/requests.service.ts";
import * as repo from "./offers.repository.ts";
import type { OfferRow, SignatureRow } from "./offers.repository.ts";

const randomSalt = () => `0x${randomBytes(32).toString("hex")}`;

export function domainOf(ctx: AppContext): TypedDataDomainJson {
  return buildDomain(ctx.manifest.chainId, ctx.manifest.contractAddress);
}

function signedBy(signatures: SignatureRow[]) {
  return {
    buyer: signatures.some((s) => s.role === "BUYER"),
    seller: signatures.some((s) => s.role === "SELLER"),
  };
}

export async function offerViewForOrder(
  _ctx: AppContext,
  db: Db,
  orderId: string,
): Promise<OfferView | null> {
  const offer = await repo.findOfferByOrder(db, orderId);
  if (offer === null) return null;
  return {
    offerHash: offer.offer_hash,
    terms: offer.terms,
    signed: signedBy(await repo.signaturesOf(db, offer.id)),
    createdAt: offer.created_at,
  };
}

// for the agreement record
export async function offerRecordForOrder(
  db: Db,
  orderId: string,
): Promise<{ offer: OfferRow; signatures: SignatureRow[] } | null> {
  const offer = await repo.findOfferByOrder(db, orderId);
  if (offer === null) return null;
  return { offer, signatures: await repo.signaturesOf(db, offer.id) };
}

function checkDurations(input: CreateOfferRequest): void {
  const inRange = (value: number, max: number) =>
    value >= DURATION_LIMITS.minSeconds && value <= max;
  if (
    !inRange(input.deliveryDuration, DURATION_LIMITS.maxDeliverySeconds) ||
    !inRange(input.reviewDuration, DURATION_LIMITS.maxReviewSeconds) ||
    !inRange(input.arbitrationDuration, DURATION_LIMITS.maxArbitrationSeconds)
  ) {
    throw errors.unprocessable(
      "Durations must be between 5 minutes and 30 days (delivery) or 7 days (review, arbitration)",
    );
  }
}

// row lock: one transition wins vs cancel/expiry
export async function createOffer(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  orderId: string,
  input: CreateOfferRequest,
) {
  ctx.sync.assertSynced();
  const { row, role } = await lockOpenRequest(ctx, tx, auth.wallet, orderId);
  if (role !== "SELLER") throw errors.forbidden("Only the seller can make an offer");
  if (!row.accepted_arbitrators.includes(input.arbitrator)) {
    throw errors.unprocessable(
      "Pick an arbitrator from the buyer's shortlist",
      "ARBITRATOR_NOT_ALLOWED",
    );
  }
  checkDurations(input);

  const sellerIdentity = await currentLegalIdentity(ctx, tx, row.seller_wallet);
  if (sellerIdentity === null) {
    throw errors.unprocessable(
      "Declare your legal identity in your profile before making an offer",
      "LEGAL_IDENTITY_REQUIRED",
    );
  }
  const buyerIdentity = await currentLegalIdentity(ctx, tx, row.buyer_wallet);
  if (buyerIdentity === null || row.brief_hash === null) {
    throw errors.conflict(
      "This request is missing its buyer details and cannot receive an offer",
      "ORDER_STATE_CONFLICT",
    );
  }

  // chain time, never the server clock
  const head = await ctx.chain.head();
  if (
    input.fundingExpiry <= head.timestamp ||
    input.fundingExpiry > head.timestamp + DURATION_LIMITS.maxFundingWindowSeconds
  ) {
    throw errors.unprocessable(
      "The funding expiry must be after now and at most 7 days ahead, in chain time",
      "VALIDATION_FAILED",
      {
        chainTime: head.timestamp,
      },
    );
  }

  // salted per party; only hashes are signed
  const buyerDetails = buildPartyDetailsDocument({
    salt: randomSalt(),
    role: "BUYER",
    wallet: row.buyer_wallet,
    ...buyerIdentity,
  });
  const sellerDetails = buildPartyDetailsDocument({
    salt: randomSalt(),
    role: "SELLER",
    wallet: row.seller_wallet,
    ...sellerIdentity,
  });
  const partyDetailsHash = combinePartyDetailsHashes(buyerDetails.hash, sellerDetails.hash);

  const terms: OrderTermsJson = {
    deploymentId: ctx.manifest.deploymentId,
    requestId: row.request_id,
    buyer: row.buyer_wallet,
    seller: row.seller_wallet,
    briefHash: row.brief_hash,
    partyDetailsHash,
    licenceMode: LICENCE_MODE_INDEX[row.licence_mode],
    licenceTemplateHash: templateForMode(row.licence_mode).hash,
    priceWei: input.priceWei,
    deliveryDuration: String(input.deliveryDuration),
    reviewDuration: String(input.reviewDuration),
    arbitrationDuration: String(input.arbitrationDuration),
    offerCreatedAt: String(head.timestamp),
    fundingExpiry: String(input.fundingExpiry),
    arbitrator: input.arbitrator,
    treasury: ctx.manifest.treasury,
    feeBps: ctx.manifest.feeBps,
    disputeDepositBps: ctx.manifest.disputeDepositBps,
  };
  await repo.insertOffer(tx, {
    id: randomUUID(),
    deploymentId: ctx.manifest.deploymentId,
    orderId: row.id,
    offerHash: hashOrderTerms(domainOf(ctx), terms),
    terms,
    buyerDetailsCanonical: buyerDetails.canonical,
    buyerDetailsHash: buyerDetails.hash,
    sellerDetailsCanonical: sellerDetails.canonical,
    sellerDetailsHash: sellerDetails.hash,
    partyDetailsHash,
  });
  return { id: row.id };
}

const FALLBACK_TEXT =
  "If the buyer opens a dispute and the arbitrator does not decide before the arbitration deadline, " +
  "the buyer is refunded in full, gets the dispute deposit back, and no licence is granted.";
const SEALED_NOTICE =
  "The other party's legal details are sealed. They are released to you only if a dispute is opened on this order.";

export async function signingPayload(
  ctx: AppContext,
  auth: AuthContext,
  orderId: string,
): Promise<SigningPayloadDto> {
  const { row, role } = await loadPartyOrder(ctx, ctx.db, auth.wallet, orderId);
  const record = await offerRecordForOrder(ctx.db, row.id);
  if (record === null || row.brief_canonical === null || row.brief_hash === null) {
    throw errors.conflict("This order has no offer to sign yet", "ORDER_STATE_CONFLICT");
  }
  const { offer, signatures } = record;
  const price = BigInt(offer.terms.priceWei);
  const fee = feeOf(price);
  const nameOf = await displayNames(ctx, [offer.terms.arbitrator]);
  const signatureOf = (wanted: "BUYER" | "SELLER") =>
    signatures.find((s) => s.role === wanted)?.signature ?? null;
  return {
    offerHash: offer.offer_hash,
    briefCanonical: row.brief_canonical,
    briefHash: row.brief_hash,
    // other party's stays sealed
    ownDetailsCanonical:
      role === "BUYER" ? offer.buyer_details_canonical : offer.seller_details_canonical,
    buyerDetailsHash: offer.buyer_details_hash,
    sellerDetailsHash: offer.seller_details_hash,
    partyDetailsHash: offer.party_details_hash,
    typedData: {
      domain: domainOf(ctx),
      types: ORDER_TERMS_TYPES,
      primaryType: ORDER_TERMS_PRIMARY_TYPE,
      message: offer.terms,
    },
    signatures: { buyer: signatureOf("BUYER"), seller: signatureOf("SELLER") },
    summary: {
      priceWei: price.toString(),
      feeWei: fee.toString(),
      sellerNetWei: (price - fee).toString(),
      disputeDepositWei: disputeDepositOf(price).toString(),
      licenceMode: row.licence_mode,
      licenceTemplateHash: offer.terms.licenceTemplateHash,
      arbitrator: offer.terms.arbitrator,
      arbitratorName: nameOf(offer.terms.arbitrator),
      fallback: FALLBACK_TEXT,
      sealedNotice: SEALED_NOTICE,
    },
  };
}

// signer recovered from the stored terms
export async function submitSignature(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  orderId: string,
  input: SubmitSignatureRequest,
): Promise<SignatureResultDto> {
  const { row, role } = await loadPartyOrder(ctx, tx, auth.wallet, orderId, true);
  const record = await offerRecordForOrder(tx, row.id);
  if (record === null)
    throw errors.conflict("This order has no offer to sign yet", "ORDER_STATE_CONFLICT");
  const { offer } = record;
  if (row.request_state !== "OFFERED" || row.chain_state !== null || row.invalidated) {
    throw errors.conflict("This offer can no longer be signed", "ORDER_STATE_CONFLICT");
  }
  if (input.offerHash !== offer.offer_hash) {
    throw errors.unprocessable(
      "The signed offer hash does not match the stored offer",
      "SIGNATURE_INVALID",
    );
  }
  const head = await ctx.chain.head();
  if (head.timestamp > Number(offer.terms.fundingExpiry)) {
    throw errors.conflict("This offer has expired", "OFFER_EXPIRED");
  }
  let recovered: string;
  try {
    recovered = recoverOrderTermsSigner(domainOf(ctx), offer.terms, input.signature).toLowerCase();
  } catch {
    recovered = "";
  }
  if (recovered !== auth.wallet) {
    throw errors.unprocessable(
      "This signature was not made by your wallet over these exact terms",
      "SIGNATURE_INVALID",
    );
  }
  await repo.insertSignature(tx, offer.id, role, auth.wallet, input.signature);

  const view = await offerViewForOrder(ctx, tx, row.id);
  if (view === null) throw new Error("Offer missing after signing");
  return { signed: view.signed, agreementState: agreementStateOf(row, view, head.timestamp) };
}
