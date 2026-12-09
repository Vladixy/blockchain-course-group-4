import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { FILE_LIMITS, PREVIEW_MODES } from "@group4/shared";
import type { CheckResultDto, FilePurpose, PreviewMode } from "@group4/shared";
import type { AppContext } from "../context.ts";
import { errors } from "../http/errors.ts";
import { check, runUploadChecks } from "./advisory-checks/index.ts";
import { detectType, isImage, isVideo } from "./advisory-checks/unexpected-type.ts";
import type { DetectedType } from "./advisory-checks/unexpected-type.ts";
import type { EncryptedFileMeta } from "./encryption/file-cipher.ts";
import { MediaProcessingError } from "./media/ffmpeg.ts";
import {
  InvalidImageError,
  makeWatermarkedPreview,
  makeWatermarkedVideoPreview,
} from "./previews/watermark.ts";
import { receiveMultipart } from "./upload.ts";
import type { ReceivedFile } from "./upload.ts";

// on disk, no db record yet
export interface PreparedFile {
  id: string;
  purpose: FilePurpose;
  storageName: string;
  originalName: string;
  mime: string;
  sizeBytes: number;
  storedBytes: number;
  sha256: string;
  encryption: Pick<EncryptedFileMeta, "iv" | "authTag" | "wrappedKey" | "ciphertextSha256"> | null;
  checks: CheckResultDto[];
}

export interface PreparedUpload {
  fields: Record<string, string>;
  final: PreparedFile | null;
  preview: PreparedFile | null;
  // call if the db commit failed
  discard: () => Promise<void>;
}

const OCTET_STREAM = "application/octet-stream";

async function storePrivate(
  ctx: AppContext,
  received: ReceivedFile,
  purpose: FilePurpose,
  mime: string,
  checks: CheckResultDto[]
): Promise<PreparedFile> {
  const stored = await ctx.storage.storeEncrypted(received.path);
  return {
    id: randomUUID(),
    purpose,
    storageName: stored.storageName,
    originalName: received.originalName,
    mime,
    sizeBytes: received.sizeBytes,
    storedBytes: stored.storedBytes,
    sha256: received.sha256,
    encryption: {
      iv: stored.iv,
      authTag: stored.authTag,
      wrappedKey: stored.wrappedKey,
      ciphertextSha256: stored.ciphertextSha256,
    },
    checks,
  };
}

async function storePreviewOf(
  ctx: AppContext,
  source: ReceivedFile,
  kind: "image" | "video" = "image"
): Promise<PreparedFile> {
  let data: Buffer;
  try {
    data =
      kind === "video"
        ? await makeWatermarkedVideoPreview(source.path, () => ctx.storage.newTempPath())
        : await makeWatermarkedPreview(source.path);
  } catch (error) {
    if (error instanceof InvalidImageError || error instanceof MediaProcessingError) {
      throw errors.unsupported(`${source.originalName}: ${error.message}`);
    }
    throw error;
  }
  const extension = kind === "video" ? "mp4" : "jpg";
  const stored = await ctx.storage.storePreview(data, extension);
  return {
    id: randomUUID(),
    purpose: "PREVIEW",
    storageName: stored.storageName,
    originalName: `preview.${extension}`,
    mime: kind === "video" ? "video/mp4" : "image/jpeg",
    sizeBytes: stored.sizeBytes,
    storedBytes: stored.sizeBytes,
    sha256: stored.sha256,
    encryption: null,
    checks: [],
  };
}

function discarder(ctx: AppContext, files: () => (PreparedFile | null)[]): () => Promise<void> {
  return async () => {
    for (const file of files()) {
      if (file !== null) await ctx.storage.erase(file.purpose, file.storageName);
    }
  };
}

// final never transformed; preview must be png/jpeg
export async function intakeArtifacts(ctx: AppContext, req: Request): Promise<PreparedUpload> {
  const upload = await receiveMultipart(req, ctx.storage, {
    final: ctx.config.maxFinalFileBytes,
    preview: FILE_LIMITS.maxPreviewSourceBytes,
  });
  let final: PreparedFile | null = null;
  let preview: PreparedFile | null = null;
  const discard = discarder(ctx, () => [final, preview]);
  try {
    const finalPart = upload.files["final"];
    if (finalPart === undefined) throw errors.badRequest("The upload has no final file");
    if (finalPart.sizeBytes === 0) throw errors.unprocessable("The final file is empty", "UPLOAD_REJECTED");
    const outcome = await runUploadChecks(
      ctx.storage.scanner,
      finalPart.path,
      finalPart.originalName,
      finalPart.sizeBytes
    );
    const previewPart = upload.files["preview"];
    if (previewPart === undefined) outcome.checks.push(check("NO_PREVIEW"));
    else preview = await storePreviewOf(ctx, previewPart);
    final = await storePrivate(
      ctx,
      finalPart,
      "FINAL",
      outcome.detected?.mime ?? OCTET_STREAM,
      outcome.checks
    );
    return { fields: upload.fields, final, preview, discard };
  } catch (error) {
    await discard();
    throw error;
  } finally {
    await upload.cleanup();
  }
}

export interface PreparedDeliveryFile {
  final: PreparedFile;
  preview: PreparedFile | null;
  previewMode: PreviewMode;
}

export interface PreparedDelivery {
  files: PreparedDeliveryFile[];
  discard: () => Promise<void>;
}

export function canAutoPreview(detected: DetectedType | null): boolean {
  return isImage(detected) || isVideo(detected);
}

function parsePreviewModes(raw: string | undefined, count: number): PreviewMode[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw ?? "[]");
  } catch {
    throw errors.badRequest("previewModes must be a JSON array");
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length !== count ||
    !parsed.every((mode) => (PREVIEW_MODES as readonly unknown[]).includes(mode))
  ) {
    throw errors.badRequest(`previewModes must list one of ${PREVIEW_MODES.join(", ")} for each file`);
  }
  return parsed as PreviewMode[];
}

// fields file0..fileN (final), example0..exampleN (seller's example image), previewModes (JSON)
export async function intakeDelivery(ctx: AppContext, req: Request): Promise<PreparedDelivery> {
  const limits: Record<string, number> = {};
  for (let i = 0; i < FILE_LIMITS.maxDeliveryFiles; i += 1) {
    limits[`file${i}`] = ctx.config.maxFinalFileBytes;
    limits[`example${i}`] = FILE_LIMITS.maxPreviewSourceBytes;
  }
  const upload = await receiveMultipart(req, ctx.storage, limits);
  const files: PreparedDeliveryFile[] = [];
  // everything written so far, for cleanup on any failure
  const created: PreparedFile[] = [];
  const discard = discarder(ctx, () => created);
  try {
    const finals: ReceivedFile[] = [];
    for (;;) {
      const part = upload.files[`file${finals.length}`];
      if (part === undefined) break;
      finals.push(part);
    }
    const total = Object.keys(upload.files).filter((name) => name.startsWith("file")).length;
    if (finals.length === 0) throw errors.badRequest("The upload has no files");
    if (total !== finals.length)
      throw errors.badRequest("Files must be numbered file0, file1, … without gaps");
    const modes = parsePreviewModes(upload.fields["previewModes"], finals.length);

    for (const [i, part] of finals.entries()) {
      const mode = modes[i] ?? "NONE";
      if (part.sizeBytes === 0) {
        throw errors.unprocessable(`${part.originalName} is empty`, "UPLOAD_REJECTED");
      }
      const outcome = await runUploadChecks(
        ctx.storage.scanner,
        part.path,
        part.originalName,
        part.sizeBytes
      );
      let preview: PreparedFile | null = null;
      if (mode === "AUTO") {
        if (!canAutoPreview(outcome.detected)) {
          throw errors.unprocessable(
            `${part.originalName}: automatic previews work only for images and videos; upload an example image instead`,
            "UPLOAD_REJECTED"
          );
        }
        preview = await storePreviewOf(ctx, part, isVideo(outcome.detected) ? "video" : "image");
        created.push(preview);
      } else if (mode === "CUSTOM") {
        const example = upload.files[`example${i}`];
        if (example === undefined) throw errors.badRequest(`No example image for ${part.originalName}`);
        preview = await storePreviewOf(ctx, example, "image");
        created.push(preview);
      } else {
        outcome.checks.push(check("NO_PREVIEW"));
      }
      const final = await storePrivate(
        ctx,
        part,
        "FINAL",
        outcome.detected?.mime ?? OCTET_STREAM,
        outcome.checks
      );
      created.push(final);
      files.push({ final, preview, previewMode: preview === null ? "NONE" : mode });
    }
    return { files, discard };
  } catch (error) {
    await discard();
    throw error;
  } finally {
    await upload.cleanup();
  }
}

const EVIDENCE_KINDS = new Set(["png", "jpeg", "pdf"]);

export async function intakeEvidence(ctx: AppContext, req: Request): Promise<PreparedUpload> {
  const upload = await receiveMultipart(req, ctx.storage, { file: FILE_LIMITS.maxEvidenceBytes });
  let final: PreparedFile | null = null;
  const discard = discarder(ctx, () => [final]);
  try {
    const part = upload.files["file"];
    if (part !== undefined) {
      const detected = await detectType(part.path);
      if (detected === null || !EVIDENCE_KINDS.has(detected.kind)) {
        throw errors.unsupported("Evidence files must be PNG, JPEG, or PDF");
      }
      final = await storePrivate(ctx, part, "EVIDENCE", detected.mime, []);
    }
    return { fields: upload.fields, final, preview: null, discard };
  } catch (error) {
    await discard();
    throw error;
  } finally {
    await upload.cleanup();
  }
}
