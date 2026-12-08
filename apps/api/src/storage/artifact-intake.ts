import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { FILE_LIMITS } from "@group4/shared";
import type { CheckResultDto, FilePurpose } from "@group4/shared";
import type { AppContext } from "../context.ts";
import { errors } from "../http/errors.ts";
import { check, runUploadChecks } from "./advisory-checks/index.ts";
import { detectType } from "./advisory-checks/unexpected-type.ts";
import type { EncryptedFileMeta } from "./encryption/file-cipher.ts";
import { InvalidImageError, makeWatermarkedPreview } from "./previews/watermark.ts";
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
  checks: CheckResultDto[],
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

async function storePreviewOf(ctx: AppContext, source: ReceivedFile): Promise<PreparedFile> {
  let image: Buffer;
  try {
    image = await makeWatermarkedPreview(source.path);
  } catch (error) {
    if (error instanceof InvalidImageError) throw errors.unsupported(error.message);
    throw error;
  }
  const stored = await ctx.storage.storePreview(image);
  return {
    id: randomUUID(),
    purpose: "PREVIEW",
    storageName: stored.storageName,
    originalName: "preview.jpg",
    mime: "image/jpeg",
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
    if (finalPart.sizeBytes === 0)
      throw errors.unprocessable("The final file is empty", "UPLOAD_REJECTED");
    const outcome = await runUploadChecks(
      ctx.storage.scanner,
      finalPart.path,
      finalPart.originalName,
      finalPart.sizeBytes,
    );
    const previewPart = upload.files["preview"];
    if (previewPart === undefined) outcome.checks.push(check("NO_PREVIEW"));
    else preview = await storePreviewOf(ctx, previewPart);
    final = await storePrivate(
      ctx,
      finalPart,
      "FINAL",
      outcome.detected?.mime ?? OCTET_STREAM,
      outcome.checks,
    );
    return { fields: upload.fields, final, preview, discard };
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
