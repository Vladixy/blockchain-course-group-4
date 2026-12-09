import { FILE_LIMITS } from "@group4/shared";
import type { FilePurpose, FileRefDto } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import type { DeleteOutcome } from "../../db/soft-delete.ts";
import { errors } from "../../http/errors.ts";
import type { PreparedFile } from "../../storage/artifact-intake.ts";
import { releaseQuota, reserveQuota } from "../../storage/quota.ts";
import { grantFor } from "./files.policy.ts";
import type { FileGrant } from "./files.policy.ts";
import * as repo from "./files.repository.ts";
import type { FileRow } from "./files.repository.ts";
import { toFileRef } from "./files.serializer.ts";

export type { FileRow } from "./files.repository.ts";
export { toFileRef } from "./files.serializer.ts";

export async function countUpload(ctx: AppContext, db: Db, wallet: string): Promise<void> {
  if ((await repo.uploadsInLastHour(db, ctx.manifest.deploymentId, wallet)) >= FILE_LIMITS.uploadsPerHour) {
    throw errors.rateLimited(`Upload limit reached: at most ${FILE_LIMITS.uploadsPerHour} uploads per hour`);
  }
  await repo.recordUploadEvent(db, ctx.manifest.deploymentId, wallet);
}

// runs in the caller's transaction
export async function persistPreparedFiles(
  ctx: AppContext,
  tx: Db,
  owner: string,
  files: (PreparedFile | null)[]
): Promise<void> {
  const present = files.filter((file): file is PreparedFile => file !== null);
  const bytes = present.reduce((sum, file) => sum + file.storedBytes, 0);
  await reserveQuota(tx, ctx.manifest.deploymentId, bytes, ctx.config.storageQuotaBytes);
  for (const file of present) await repo.insertFile(tx, ctx.manifest.deploymentId, owner, file);
}

// hard deletes only; soft deletes erase nothing
export async function eraseDeleted(ctx: AppContext, outcome: DeleteOutcome): Promise<void> {
  for (const file of outcome.erasedFiles) {
    await ctx.storage.erase(file.purpose as FilePurpose, file.storageName);
    await releaseQuota(ctx.db, ctx.manifest.deploymentId, file.storedBytes);
  }
}

export async function fileRefs(
  ctx: AppContext,
  db: Db,
  ids: (string | null)[]
): Promise<Map<string, FileRefDto>> {
  const wanted = ids.filter((id): id is string => id !== null);
  const rows = await repo.findFiles(db, ctx.manifest.deploymentId, wanted);
  return new Map(rows.map((row) => [row.id, toFileRef(row)]));
}

export async function fileRows(
  ctx: AppContext,
  db: Db,
  ids: (string | null)[]
): Promise<Map<string, FileRow>> {
  const wanted = ids.filter((id): id is string => id !== null);
  const rows = await repo.findFiles(db, ctx.manifest.deploymentId, wanted);
  return new Map(rows.map((row) => [row.id, row]));
}

export function bytesPresent(ctx: AppContext, row: FileRow): boolean {
  return ctx.storage.exists(row.purpose, row.storage_name);
}

// 404 so ids can't be probed; 503 if node unreadable
export async function authorizeFile(
  ctx: AppContext,
  viewer: string | null,
  fileId: string,
  kind: "meta" | "preview" | "download"
): Promise<{ file: FileRow; grant: FileGrant }> {
  ctx.sync.assertServing();
  const file = await repo.findFile(ctx.db, ctx.manifest.deploymentId, fileId);
  if (file === null) throw errors.notFound();
  const isPublicKind = file.purpose === "PREVIEW" || file.purpose === "MEDIA";
  if (kind === "preview" && !isPublicKind) throw errors.notFound();
  // previews and media are view-only, never offered as a download
  if (kind === "download" && isPublicKind) throw errors.notFound();
  const [deliveries, products, evidence, listings] = await Promise.all([
    repo.deliveryLinks(ctx.db, file.id),
    repo.productLinks(ctx.db, file.id),
    repo.evidenceLinks(ctx.db, file.id),
    repo.listingMediaLinks(ctx.db, file.id),
  ]);
  const grant = await grantFor(ctx, file, { deliveries, products, evidence, listings }, viewer);
  if (grant === null) throw errors.notFound();
  return { file, grant };
}
