import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import { HEADERS, IDEMPOTENCY_TTL_SECONDS } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import type { Db } from "../../db/client.ts";
import { withTransaction } from "../../db/client.ts";
import { claimKey, purgeExpiredKey, readKey, storeResult } from "./idempotency.repository.ts";
import { errors } from "../errors.ts";
import { authOf, validated } from "./request-context.ts";

export interface IdempotentResult<T> {
  status: number;
  body: T;
  replayed: boolean;
}

// key and mutation commit together; extraDigest covers non-JSON input
export async function idempotent<T>(
  ctx: AppContext,
  req: Request,
  res: Response,
  successStatus: number,
  work: (tx: Db) => Promise<T>,
  extraDigest = "",
): Promise<IdempotentResult<T>> {
  const auth = authOf(res);
  const key = req.get(HEADERS.idempotency);
  if (key === undefined || key.length < 8 || key.length > 128) {
    throw errors.badRequest(
      "This request needs an Idempotency-Key header",
      "IDEMPOTENCY_KEY_REQUIRED",
    );
  }
  const route = `${req.method} ${req.baseUrl}${req.path}`;
  const digest = createHash("sha256")
    .update(JSON.stringify({ route, body: validated<unknown>(res, "body") ?? null, extraDigest }))
    .digest("hex");
  const scope = { deploymentId: ctx.manifest.deploymentId, wallet: auth.wallet, route, key };

  return withTransaction(ctx.db, async (tx) => {
    await purgeExpiredKey(tx, scope);
    const claimed = await claimKey(tx, scope, digest, IDEMPOTENCY_TTL_SECONDS);
    if (!claimed) {
      const saved = await readKey(tx, scope);
      if (saved === null || saved.request_digest !== digest) {
        throw errors.conflict(
          "This Idempotency-Key was already used with a different request",
          "IDEMPOTENCY_CONFLICT",
        );
      }
      // same handler, same body type
      return { status: saved.status, body: saved.response as T, replayed: true };
    }
    const body = await work(tx);
    await storeResult(tx, scope, successStatus, body);
    return { status: successStatus, body, replayed: false };
  });
}
