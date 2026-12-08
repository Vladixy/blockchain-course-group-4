import { randomUUID } from "node:crypto";
import { buildArtifactManifest, CHECK_MESSAGES, sha256ToBytes32 } from "@group4/shared";
import type { CheckResultDto, DeliveryDraftDto, DeliveryDto, FileRefDto } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { deleteRecord } from "../../db/soft-delete.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import type { PreparedUpload } from "../../storage/artifact-intake.ts";
import {
  countUpload,
  eraseDeleted,
  fileRows,
  persistPreparedFiles,
  toFileRef,
} from "../files/files.service.ts";
import { loadPartyOrder, loadViewableOrder } from "../orders/orders.service.ts";
import type { OrderRow } from "../orders/orders.service.ts";
import * as repo from "./deliveries.repository.ts";
import type { DeliveryRow } from "./deliveries.repository.ts";
import { toDraftDto } from "./deliveries.serializer.ts";

// runs before any byte is received
export async function requireUploadableOrder(
  ctx: AppContext,
  auth: AuthContext,
  orderId: string,
): Promise<OrderRow> {
  ctx.sync.assertSynced();
  const { row, role } = await loadPartyOrder(ctx, ctx.db, auth.wallet, orderId);
  if (role !== "SELLER") throw errors.forbidden("Only the seller can upload a delivery");
  if (row.chain_state !== "FUNDED" && row.chain_state !== "SUBMITTED") {
    throw errors.conflict(
      "Deliveries can be uploaded only while the order is funded or submitted",
      "ORDER_STATE_CONFLICT",
    );
  }
  return row;
}

async function draftDtos(
  ctx: AppContext,
  db: Db,
  rows: DeliveryRow[],
): Promise<DeliveryDraftDto[]> {
  const files = await fileRows(
    ctx,
    db,
    rows.flatMap((row) => [row.final_file_id, row.preview_file_id]),
  );
  const result: DeliveryDraftDto[] = [];
  for (const row of rows) {
    const final = files.get(row.final_file_id);
    if (final === undefined) continue;
    const preview = row.preview_file_id === null ? undefined : files.get(row.preview_file_id);
    result.push(
      toDraftDto(
        row,
        toFileRef(final),
        preview === undefined ? null : toFileRef(preview),
        final.checks,
      ),
    );
  }
  return result;
}

// draft only, review starts on submitDelivery tx
export async function recordUpload(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  order: OrderRow,
  upload: PreparedUpload,
): Promise<DeliveryDraftDto> {
  const final = upload.final;
  if (final === null || final.encryption === null)
    throw errors.badRequest("The upload has no final file");
  await countUpload(ctx, tx, auth.wallet);
  await persistPreparedFiles(ctx, tx, auth.wallet, [final, upload.preview]);

  const manifest = buildArtifactManifest({
    resourceKey: order.order_key,
    creator: auth.wallet,
    final: {
      fileId: final.id,
      mime: final.mime,
      sizeBytes: final.sizeBytes,
      sha256: final.sha256,
      ciphertextSha256: final.encryption.ciphertextSha256,
    },
    preview:
      upload.preview === null ? null : { fileId: upload.preview.id, sha256: upload.preview.sha256 },
  });
  const manifestId = randomUUID();
  await repo.insertManifest(tx, {
    id: manifestId,
    deploymentId: ctx.manifest.deploymentId,
    manifestHash: manifest.hash,
    canonical: manifest.canonical,
    finalFileId: final.id,
    previewFileId: upload.preview?.id ?? null,
    resourceKey: order.order_key,
    creator: auth.wallet,
  });
  const deliveryId = randomUUID();
  const contentHash = sha256ToBytes32(final.sha256);
  await repo.insertDelivery(tx, {
    id: deliveryId,
    deploymentId: ctx.manifest.deploymentId,
    orderId: order.id,
    uploader: auth.wallet,
    finalFileId: final.id,
    previewFileId: upload.preview?.id ?? null,
    manifestId,
    contentHash,
    manifestHash: manifest.hash,
  });
  // hash submitted first, file uploaded later
  if (order.content_hash === contentHash && order.manifest_hash !== null) {
    await repo.confirmMatchingUpload(
      tx,
      order.id,
      order.seller_wallet,
      contentHash,
      order.manifest_hash,
    );
  }
  const row = await repo.findDelivery(tx, deliveryId);
  if (row === null) throw new Error("Delivery missing after insert");
  const [dto] = await draftDtos(ctx, tx, [row]);
  if (dto === undefined) throw new Error("Delivery files missing after insert");
  return dto;
}

const FILE_MISSING: CheckResultDto = { code: "FILE_MISSING", message: CHECK_MESSAGES.FILE_MISSING };

// advisory only; file-missing when no hash match
export function checksForConfirmed(
  confirmed: { checks: CheckResultDto[] } | null,
  onChain: boolean,
): CheckResultDto[] {
  if (!onChain) return [];
  return confirmed === null ? [FILE_MISSING] : confirmed.checks;
}

export async function getDelivery(
  ctx: AppContext,
  auth: AuthContext,
  orderId: string,
): Promise<DeliveryDto> {
  const { row: order, role } = await loadViewableOrder(ctx, ctx.db, auth.wallet, orderId);
  const onChain =
    order.content_hash !== null && order.manifest_hash !== null && order.review_deadline !== null
      ? {
          contentHash: order.content_hash,
          manifestHash: order.manifest_hash,
          reviewDeadline: order.review_deadline,
        }
      : null;

  const confirmedRow = onChain === null ? null : await repo.confirmedDelivery(ctx.db, order.id);
  let confirmed: DeliveryDto["confirmed"] = null;
  let confirmedChecks: { checks: CheckResultDto[] } | null = null;
  if (confirmedRow !== null && onChain !== null) {
    const files = await fileRows(ctx, ctx.db, [
      confirmedRow.final_file_id,
      confirmedRow.preview_file_id,
    ]);
    const final = files.get(confirmedRow.final_file_id);
    const manifest = await repo.findManifest(ctx.db, confirmedRow.manifest_id);
    if (final !== undefined && manifest !== null) {
      const preview =
        confirmedRow.preview_file_id === null ? undefined : files.get(confirmedRow.preview_file_id);
      const previewRef: FileRefDto | null = preview === undefined ? null : toFileRef(preview);
      confirmed = {
        deliveryId: confirmedRow.id,
        manifestCanonical: manifest.canonical,
        manifestHash: manifest.manifest_hash,
        manifestMatchesChain: manifest.manifest_hash === onChain.manifestHash,
        finalFile: toFileRef(final),
        previewFile: previewRef,
      };
      confirmedChecks = { checks: final.checks };
    }
  }

  const canDownloadFinal =
    confirmed !== null &&
    (role === "SELLER" ||
      (role === "BUYER" && order.licence_granted) ||
      (role === "ARBITRATOR" && order.chain_state === "DISPUTED"));

  return {
    onChain,
    confirmed,
    checks: checksForConfirmed(confirmedChecks, onChain !== null),
    canDownloadFinal,
    // seller only
    drafts:
      role === "SELLER"
        ? await draftDtos(ctx, ctx.db, await repo.uploadsOf(ctx.db, order.id, auth.wallet))
        : [],
    indexedBlock: ctx.sync.indexedBlock,
  };
}

// never the submitted delivery
export async function deleteDraft(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  orderId: string,
  deliveryId: string,
) {
  const { row: order, role } = await loadPartyOrder(ctx, tx, auth.wallet, orderId);
  const delivery = await repo.findDelivery(tx, deliveryId);
  if (
    role !== "SELLER" ||
    delivery === null ||
    delivery.order_id !== order.id ||
    delivery.uploader_wallet !== auth.wallet
  ) {
    throw errors.notFound();
  }
  if (delivery.submitted) {
    throw errors.conflict(
      "The submitted delivery is part of the order record and cannot be deleted",
      "NOT_DELETABLE",
    );
  }
  const fileIds = [
    delivery.final_file_id,
    ...(delivery.preview_file_id === null ? [] : [delivery.preview_file_id]),
  ];
  return deleteRecord(tx, ctx.config.useSoftDelete, "deliveries", delivery.id, fileIds);
}

// for products and purchases
export function confirmedDeliveryOf(db: Db, orderId: string): Promise<DeliveryRow | null> {
  return repo.confirmedDelivery(db, orderId);
}

export const confirmMatchingUpload = repo.confirmMatchingUpload;
export const insertArtifactManifest = repo.insertManifest;
export const findArtifactManifest = repo.findManifest;
export { eraseDeleted };
