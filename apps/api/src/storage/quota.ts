import type { Db } from "../db/client.ts";
import { releaseStorage, reserveStorage } from "../db/deployments.repository.ts";
import { errors } from "../http/errors.ts";

// atomic UPDATE; soft-deleted files still count
export async function reserveQuota(
  db: Db,
  deploymentId: string,
  bytes: number,
  quotaBytes: number,
): Promise<void> {
  if (!(await reserveStorage(db, deploymentId, bytes, quotaBytes))) {
    throw errors.quotaExceeded(
      "The storage quota of this deployment is full; the upload was not stored",
      {
        quotaBytes,
        reason: "QUOTA_EXCEEDED",
      },
    );
  }
}

export function releaseQuota(db: Db, deploymentId: string, bytes: number): Promise<void> {
  return releaseStorage(db, deploymentId, bytes);
}
