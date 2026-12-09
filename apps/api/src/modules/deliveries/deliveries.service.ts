import { randomUUID } from "node:crypto";
import { buildDeliveryManifest, CHECK_MESSAGES, deliveryContentHash } from "@group4/shared";
import type { CheckResultDto, DeliveryDraftDto, DeliveryDto, DeliveryFileDto } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { deleteRecord } from "../../db/soft-delete.ts";
import { errors } from "../../http/errors.ts";
import type { AuthContext } from "../../http/middleware/request-context.ts";
import type { PreparedDelivery } from "../../storage/artifact-intake.ts";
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
import type { DeliveryFileRow, DeliveryRow } from "./deliveries.repository.ts";
import type { FileRow } from "../files/files.service.ts";
import { toDraftDto } from "./deliveries.serializer.ts";

// runs before any byte is received
export async function requireUploadableOrder(
  ctx: AppContext,
  auth: AuthContext,
  orderId: string
): Promise<OrderRow> {
  ctx.sync.assertSynced();
  const { row, role } = await loadPartyOrder(ctx, ctx.db, auth.wallet, orderId);
  if (role !== "SELLER") throw errors.forbidden("Only the seller can upload a delivery");
  if (row.chain_state !== "FUNDED" && row.chain_state !== "SUBMITTED") {
    throw errors.conflict(
      "Deliveries can be uploaded only while the order is funded or submitted",
      "ORDER_STATE_CONFLICT"
    );
  }
  return row;
}

// legacy rows without delivery_files fall back to the single-file columns
function fileListOf(row: DeliveryRow, listed: DeliveryFileRow[] | undefined): DeliveryFileRow[] {
  if (listed !== undefined && listed.length > 0) return listed;
  return [
    {
      delivery_id: row.id,
      position: 0,
      file_id: row.final_file_id,
      preview_file_id: row.preview_file_id,
      preview_mode: row.preview_file_id === null ? "NONE" : "CUSTOM",
    },
  ];
}

// null if any delivered file row is gone
async function deliveryFileDtos(
  ctx: AppContext,
  db: Db,
  rows: DeliveryRow[]
): Promise<Map<string, DeliveryFileDto[]>> {
  const listed = await repo.filesOfDeliveries(
    db,
    rows.map((row) => row.id)
  );
  const lists = new Map(rows.map((row) => [row.id, fileListOf(row, listed.get(row.id))]));
  const files: Map<string, FileRow> = await fileRows(
    ctx,
    db,
    [...lists.values()].flat().flatMap((entry) => [entry.file_id, entry.preview_file_id])
  );
  const result = new Map<string, DeliveryFileDto[]>();
  for (const [deliveryId, entries] of lists) {
    const dtos: DeliveryFileDto[] = [];
    for (const entry of entries) {
      const final = files.get(entry.file_id);
      if (final === undefined) break;
      const preview = entry.preview_file_id === null ? undefined : files.get(entry.preview_file_id);
      dtos.push({
        file: toFileRef(final),
        preview: preview === undefined ? null : toFileRef(preview),
        previewMode: preview === undefined ? "NONE" : entry.preview_mode,
        checks: final.checks,
      });
    }
    if (dtos.length === entries.length) result.set(deliveryId, dtos);
  }
  return result;
}

// one entry per code, so the summary stays short
function mergedChecks(files: DeliveryFileDto[]): CheckResultDto[] {
  const byCode = new Map<string, CheckResultDto>();
  for (const file of files) for (const check of file.checks) byCode.set(check.code, check);
  return [...byCode.values()];
}

async function draftDtos(ctx: AppContext, db: Db, rows: DeliveryRow[]): Promise<DeliveryDraftDto[]> {
  const filesById = await deliveryFileDtos(ctx, db, rows);
  const result: DeliveryDraftDto[] = [];
  for (const row of rows) {
    const files = filesById.get(row.id);
    const first = files?.[0];
    if (files === undefined || first === undefined) continue;
    result.push(toDraftDto(row, files, mergedChecks(files)));
  }
  return result;
}

// draft only, review starts on submitDelivery tx
export async function recordUpload(
  ctx: AppContext,
  tx: Db,
  auth: AuthContext,
  order: OrderRow,
  upload: PreparedDelivery
): Promise<DeliveryDraftDto> {
  const first = upload.files[0];
  if (first === undefined) throw errors.badRequest("The upload has no files");
  await countUpload(ctx, tx, auth.wallet);
  await persistPreparedFiles(
    ctx,
    tx,
    auth.wallet,
    upload.files.flatMap((entry) => [entry.final, entry.preview])
  );

  const manifest = buildDeliveryManifest({
    resourceKey: order.order_key,
    creator: auth.wallet,
    files: upload.files.map(({ final, preview, previewMode }) => {
      if (final.encryption === null) throw new Error("Delivered files are always encrypted");
      return {
        fileId: final.id,
        mime: final.mime,
        sizeBytes: final.sizeBytes,
        sha256: final.sha256,
        ciphertextSha256: final.encryption.ciphertextSha256,
        preview:
          preview === null || previewMode === "NONE"
            ? null
            : { fileId: preview.id, sha256: preview.sha256, mode: previewMode },
      };
    }),
  });
  const manifestId = randomUUID();
  await repo.insertManifest(tx, {
    id: manifestId,
    deploymentId: ctx.manifest.deploymentId,
    manifestHash: manifest.hash,
    canonical: manifest.canonical,
    finalFileId: first.final.id,
    previewFileId: first.preview?.id ?? null,
    resourceKey: order.order_key,
    creator: auth.wallet,
  });
  const deliveryId = randomUUID();
  const contentHash = deliveryContentHash(upload.files.map((entry) => entry.final.sha256));
  await repo.insertDelivery(tx, {
    id: deliveryId,
    deploymentId: ctx.manifest.deploymentId,
    orderId: order.id,
    uploader: auth.wallet,
    finalFileId: first.final.id,
    previewFileId: first.preview?.id ?? null,
    manifestId,
    contentHash,
    manifestHash: manifest.hash,
  });
  await repo.insertDeliveryFiles(
    tx,
    deliveryId,
    upload.files.map((entry) => ({
      fileId: entry.final.id,
      previewFileId: entry.preview?.id ?? null,
      previewMode: entry.previewMode,
    }))
  );
  // hash submitted first, file uploaded later
  if (order.content_hash === contentHash && order.manifest_hash !== null) {
    await repo.confirmMatchingUpload(tx, order.id, order.seller_wallet, contentHash, order.manifest_hash);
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
  onChain: boolean
): CheckResultDto[] {
  if (!onChain) return [];
  return confirmed === null ? [FILE_MISSING] : confirmed.checks;
}

export async function getDelivery(ctx: AppContext, auth: AuthContext, orderId: string): Promise<DeliveryDto> {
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
    const files = (await deliveryFileDtos(ctx, ctx.db, [confirmedRow])).get(confirmedRow.id);
    const first = files?.[0];
    const manifest = await repo.findManifest(ctx.db, confirmedRow.manifest_id);
    if (files !== undefined && first !== undefined && manifest !== null) {
      confirmed = {
        deliveryId: confirmedRow.id,
        manifestCanonical: manifest.canonical,
        manifestHash: manifest.manifest_hash,
        manifestMatchesChain: manifest.manifest_hash === onChain.manifestHash,
        finalFile: first.file,
        previewFile: first.preview,
        files,
      };
      confirmedChecks = { checks: mergedChecks(files) };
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
  deliveryId: string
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
      "NOT_DELETABLE"
    );
  }
  const listed = (await repo.filesOfDeliveries(tx, [delivery.id])).get(delivery.id);
  const fileIds = [
    ...new Set(
      fileListOf(delivery, listed)
        .flatMap((entry) => [entry.file_id, entry.preview_file_id])
        .filter((value): value is string => value !== null)
    ),
  ];
  return deleteRecord(tx, ctx.config.useSoftDelete, "deliveries", delivery.id, fileIds);
}

// commission resale reuses exactly one file
export async function deliveryFileCount(db: Db, delivery: DeliveryRow): Promise<number> {
  const listed = (await repo.filesOfDeliveries(db, [delivery.id])).get(delivery.id);
  return fileListOf(delivery, listed).length;
}

// for products and purchases
export function confirmedDeliveryOf(db: Db, orderId: string): Promise<DeliveryRow | null> {
  return repo.confirmedDelivery(db, orderId);
}

export const confirmMatchingUpload = repo.confirmMatchingUpload;
export const insertArtifactManifest = repo.insertManifest;
export const findArtifactManifest = repo.findManifest;
export { eraseDeleted };
