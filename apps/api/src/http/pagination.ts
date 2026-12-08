import type { Request } from "express";
import { HEADERS } from "@group4/shared";
import type { Page } from "@group4/shared";
import { errors } from "./errors.ts";

// keyset over (created_at DESC, id DESC)
export interface Cursor {
  createdAt: string;
  id: string;
}

export function decodeCursor(raw: string | undefined): Cursor | null {
  if (raw === undefined) return null;
  try {
    const [createdAt, id] = Buffer.from(raw, "base64url").toString("utf8").split("|");
    if (createdAt === undefined || id === undefined || Number.isNaN(Date.parse(createdAt)))
      throw new Error("bad");
    return { createdAt, id };
  } catch {
    throw errors.badRequest("The pagination cursor is not valid");
  }
}

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(`${cursor.createdAt}|${cursor.id}`, "utf8").toString("base64url");
}

// expects limit + 1 rows
export function toPage<Row extends { id: string; created_at: Date }, T>(
  rows: Row[],
  limit: number,
  indexedBlock: number,
  map: (row: Row) => T,
): Page<T> {
  const visible = rows.slice(0, limit);
  const last = visible.at(-1);
  const nextCursor =
    rows.length > limit && last !== undefined
      ? encodeCursor({ createdAt: last.created_at.toISOString(), id: last.id })
      : null;
  return { items: visible.map(map), nextCursor, indexedBlock };
}

// required for drafts and listings
export function ifMatchVersion(req: Request): number {
  const raw = req.get(HEADERS.ifMatch);
  if (raw === undefined)
    throw errors.badRequest(
      "This update needs an If-Match header with the version you edited",
      "PRECONDITION_REQUIRED",
    );
  const version = Number(raw.replaceAll('"', ""));
  if (!Number.isInteger(version) || version < 1)
    throw errors.badRequest("If-Match must carry a version number", "PRECONDITION_REQUIRED");
  return version;
}
