import type { AppContext } from "../context.ts";
import type { Db } from "../db/client.ts";
import { advanceCursor, findDeployment } from "../db/deployments.repository.ts";

export interface Cursor {
  number: number;
  hash: string;
  timestamp: number;
}

// last fully applied block, moves only in batch tx
export async function readCursor(
  ctx: AppContext,
): Promise<{ cursor: Cursor; haltedReason: string | null }> {
  const row = await findDeployment(ctx.db, ctx.manifest.deploymentId);
  if (row === null) throw new Error("The active deployment is missing from the database");
  return {
    cursor: {
      number: row.cursor_block,
      hash: row.cursor_block_hash,
      timestamp: row.cursor_block_time,
    },
    haltedReason: row.halted_reason,
  };
}

export function moveCursor(ctx: AppContext, tx: Db, cursor: Cursor): Promise<void> {
  return advanceCursor(tx, ctx.manifest.deploymentId, cursor);
}
