import { randomBytes, randomUUID } from "node:crypto";
import { buildDisputeReason, buildResolution, disputeDepositOf } from "@group4/shared";
import type {
  DisputeDraftDto,
  DisputeDto,
  DisputeStatus,
  EvidenceDto,
  OrderRole,
  Page,
  ResolutionPreparedDto,
  ResolutionRequest,
} from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import { decodeCursor, toPage } from "../../http/pagination.ts";
import type { PreparedUpload } from "../../storage/artifact-intake.ts";
import { countUpload, fileRefs, persistPreparedFiles } from "../files/files.service.ts";
import { findOrderById, loadPartyOrder, roleInOrder } from "../orders/orders.service.ts";
import type { OrderRow } from "../orders/orders.service.ts";
import { roleInCase } from "./disputes.policy.ts";
import * as repo from "./disputes.repository.ts";
import type { DisputeRow } from "./disputes.repository.ts";

const randomSalt = () => `0x${randomBytes(32).toString("hex")}`;

export async function disputeSummaryForOrder(
  _ctx: AppContext,
  orderId: string,
  includeDraft: boolean,
): Promise<{ id: string; status: DisputeStatus } | null> {
  const row = await repo.findByOrder(_ctx.db, orderId);
  if (row === null || row.status === "ABANDONED") return null;
  if (row.status === "DRAFT" && !includeDraft) return null;
  return { id: row.id, status: row.status };
}

// freezes nothing until openDispute
export async function createDraft(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  orderId: string,
  reason: string,
): Promise<DisputeDraftDto> {
  ctx.sync.assertSynced();
  const { row: order, role } = await loadPartyOrder(ctx, tx, auth.wallet, orderId, true);
  if (role !== "BUYER") throw errors.forbidden("Only the buyer can dispute a delivery");
  if (
    order.chain_state !== "SUBMITTED" ||
    order.review_deadline === null ||
    order.price_wei === null
  ) {
    throw errors.conflict(
      "A dispute can be opened only on a submitted delivery",
      "ORDER_STATE_CONFLICT",
    );
  }
  const head = await ctx.chain.head();
  if (head.timestamp > order.review_deadline) {
    throw errors.conflict(
      "The review deadline has passed; a dispute is no longer timely",
      "ORDER_STATE_CONFLICT",
    );
  }
  const depositWei = disputeDepositOf(BigInt(order.price_wei)).toString();
  const existing = await repo.findByOrder(tx, order.id);
  if (existing !== null) {
    if (existing.status !== "DRAFT" || existing.reason_canonical === null) {
      throw errors.conflict("This order already has a dispute", "ORDER_STATE_CONFLICT");
    }
    // one draft per order
    return {
      disputeId: existing.id,
      orderKey: order.order_key,
      reasonHash: existing.reason_hash,
      reasonCanonical: existing.reason_canonical,
      depositWei,
    };
  }
  const doc = buildDisputeReason({
    salt: randomSalt(),
    deploymentId: ctx.manifest.deploymentId,
    orderKey: order.order_key,
    actor: auth.wallet,
    reason,
  });
  const id = randomUUID();
  await repo.insertDraft(tx, {
    id,
    deploymentId: ctx.manifest.deploymentId,
    orderId: order.id,
    opener: auth.wallet,
    reason,
    canonical: doc.canonical,
    hash: doc.hash,
  });
  return {
    disputeId: id,
    orderKey: order.order_key,
    reasonHash: doc.hash,
    reasonCanonical: doc.canonical,
    depositWei,
  };
}

async function loadCase(
  ctx: AppContext,
  db: Db,
  wallet: string,
  id: string,
): Promise<{ dispute: DisputeRow; order: OrderRow; role: OrderRole }> {
  const dispute = await repo.findById(db, ctx.manifest.deploymentId, id);
  const order = dispute === null ? null : await findOrderById(ctx, db, dispute.order_id);
  const role = dispute === null || order === null ? null : roleInCase(order, dispute, wallet);
  if (dispute === null || order === null || role === null) throw errors.notFound();
  return { dispute, order, role };
}

async function toDto(
  ctx: AppContext,
  dispute: DisputeRow,
  order: OrderRow,
  role: OrderRole,
): Promise<DisputeDto> {
  const evidenceRows = await repo.evidenceOf(ctx.db, dispute.id);
  const refs = await fileRefs(
    ctx,
    ctx.db,
    evidenceRows.map((row) => row.file_id),
  );
  const evidence: EvidenceDto[] = evidenceRows.map((row) => ({
    id: row.id,
    authorWallet: row.author_wallet,
    authorRole: roleInOrder(order, row.author_wallet) ?? "BUYER",
    text: row.body,
    file: row.file_id === null ? null : (refs.get(row.file_id) ?? null),
    createdAt: row.created_at.toISOString(),
  }));
  const resolutions = await repo.resolutionsOf(ctx.db, dispute.id);
  // on-chain resolution, matched by hash
  const confirmed = resolutions.find((r) => r.resolution_hash === order.resolution_hash) ?? null;
  const settled =
    order.chain_state === "SETTLED" && order.outcome !== null && order.settled_at !== null;
  return {
    id: dispute.id,
    orderId: order.id,
    orderKey: order.order_key,
    status: dispute.status,
    role,
    buyerWallet: order.buyer_wallet,
    sellerWallet: order.seller_wallet,
    arbitrator: order.arbitrator_wallet ?? "",
    priceWei: order.price_wei ?? "0",
    depositWei: order.deposit_wei ?? disputeDepositOf(BigInt(order.price_wei ?? "0")).toString(),
    reason: dispute.reason,
    reasonHash: dispute.reason_hash,
    reasonCanonical: dispute.reason_canonical,
    openedAt: dispute.opened_at,
    arbitrationDeadline: dispute.arbitration_deadline,
    evidence,
    outcome:
      settled && order.outcome !== null && order.settled_at !== null
        ? {
            outcome: order.outcome,
            buyerRefundWei: order.buyer_refund_wei ?? "0",
            licenceGranted: order.licence_granted,
            resolutionHash: order.outcome === "ARBITRATED" ? order.resolution_hash : null,
            reason: confirmed?.reason ?? null,
            settledAt: order.settled_at,
          }
        : null,
    resolutionDrafts:
      role === "ARBITRATOR"
        ? resolutions.map((r) => ({
            resolutionHash: r.resolution_hash,
            buyerRefundWei: r.buyer_refund_wei,
            grantLicence: r.grant_licence,
            reason: r.reason,
            createdAt: r.created_at.toISOString(),
          }))
        : [],
    chainTime: ctx.sync.chainTime,
    indexedBlock: ctx.sync.indexedBlock,
  };
}

export async function getDispute(
  ctx: AppContext,
  auth: AuthContext,
  id: string,
): Promise<DisputeDto> {
  const { dispute, order, role } = await loadCase(ctx, ctx.db, auth.wallet, id);
  return toDto(ctx, dispute, order, role);
}

export async function listDisputes(
  ctx: AppContext,
  auth: AuthContext,
  query: { status?: "active" | "terminal" | undefined; cursor?: string | undefined; limit: number },
): Promise<Page<DisputeDto>> {
  const rows = await repo.listForWallet(
    ctx.db,
    ctx.manifest.deploymentId,
    auth.wallet,
    query.status,
    decodeCursor(query.cursor),
    query.limit,
  );
  const dtos = new Map<string, DisputeDto>();
  for (const row of rows) {
    const order = await findOrderById(ctx, ctx.db, row.order_id);
    const role = order === null ? null : roleInCase(order, row, auth.wallet);
    if (order !== null && role !== null) dtos.set(row.id, await toDto(ctx, row, order, role));
  }
  const page = toPage(rows, query.limit, ctx.sync.indexedBlock, (row) => dtos.get(row.id) ?? null);
  return { ...page, items: page.items.filter((item): item is DisputeDto => item !== null) };
}

async function requireActiveCase(ctx: AppContext, db: Db, wallet: string, id: string) {
  ctx.sync.assertSynced();
  const found = await loadCase(ctx, db, wallet, id);
  if (found.dispute.status !== "ACTIVE" || found.dispute.arbitration_deadline === null) {
    throw errors.conflict("This dispute is not active", "ORDER_STATE_CONFLICT");
  }
  const head = await ctx.chain.head();
  if (head.timestamp > found.dispute.arbitration_deadline) {
    throw errors.conflict("The arbitration deadline has passed", "ORDER_STATE_CONFLICT");
  }
  return found;
}

// runs before any byte is received
export async function requireEvidenceAllowed(
  ctx: AppContext,
  auth: AuthContext,
  id: string,
): Promise<void> {
  const { role } = await requireActiveCase(ctx, ctx.db, auth.wallet, id);
  if (role === "ARBITRATOR") throw errors.forbidden("Only the order parties can add evidence");
}

export async function addEvidence(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  id: string,
  text: string,
  upload: PreparedUpload,
): Promise<{ id: string }> {
  const { dispute, role } = await requireActiveCase(ctx, tx, auth.wallet, id);
  if (role === "ARBITRATOR") throw errors.forbidden("Only the order parties can add evidence");
  if (upload.final !== null) {
    await countUpload(ctx, tx, auth.wallet);
    await persistPreparedFiles(ctx, tx, auth.wallet, [upload.final]);
  }
  const evidenceId = randomUUID();
  await repo.insertEvidence(tx, {
    id: evidenceId,
    deploymentId: ctx.manifest.deploymentId,
    disputeId: dispute.id,
    author: auth.wallet,
    body: text,
    fileId: upload.final?.id ?? null,
  });
  return { id: evidenceId };
}

// settles only on resolveDispute
export async function prepareResolution(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  id: string,
  input: ResolutionRequest,
): Promise<ResolutionPreparedDto> {
  const { dispute, order, role } = await requireActiveCase(ctx, tx, auth.wallet, id);
  if (role !== "ARBITRATOR")
    throw errors.forbidden("Only the arbitrator named in this order can resolve it");
  const price = BigInt(order.price_wei ?? "0");
  const refund = BigInt(input.buyerRefundWei);
  if (refund > price) throw errors.unprocessable("The buyer refund cannot exceed the order price");
  if (input.grantLicence && refund === price) {
    throw errors.unprocessable(
      "A full refund cannot grant a licence: granting one needs a positive seller allocation",
    );
  }
  const doc = buildResolution({
    salt: randomSalt(),
    deploymentId: ctx.manifest.deploymentId,
    orderKey: order.order_key,
    actor: auth.wallet,
    buyerRefundWei: input.buyerRefundWei,
    grantLicence: input.grantLicence,
    reason: input.reason,
  });
  await repo.insertResolution(tx, {
    id: randomUUID(),
    deploymentId: ctx.manifest.deploymentId,
    disputeId: dispute.id,
    arbitrator: auth.wallet,
    canonical: doc.canonical,
    hash: doc.hash,
    buyerRefundWei: input.buyerRefundWei,
    grantLicence: input.grantLicence,
    reason: input.reason,
  });
  return {
    orderKey: order.order_key,
    resolutionHash: doc.hash,
    resolutionCanonical: doc.canonical,
    buyerRefundWei: input.buyerRefundWei,
    grantLicence: input.grantLicence,
    reason: input.reason,
    createdAt: new Date().toISOString(),
  };
}
