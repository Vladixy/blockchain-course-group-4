import type { Request, RequestHandler } from "express";
import type { ModeSettings } from "../../config/modes.ts";
import { errors } from "../errors.ts";

interface Bucket {
  count: number;
  resetAt: number;
}

// cloudflare header when deployed, else socket
export function clientAddress(req: Request, mode: ModeSettings): string {
  if (mode.clientAddressHeader !== null) {
    const forwarded = req.get(mode.clientAddressHeader);
    if (forwarded !== undefined && forwarded !== "") return forwarded;
  }
  return req.socket.remoteAddress ?? "unknown";
}

// in-memory fixed window, single process only
export function rateLimit(
  mode: ModeSettings,
  options: { name: string; limit: number; windowMs: number },
): RequestHandler {
  const buckets = new Map<string, Bucket>();
  return (req, _res, next) => {
    const now = Date.now();
    if (buckets.size > 10_000) {
      for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
    }
    const key = `${options.name}:${clientAddress(req, mode)}`;
    const bucket = buckets.get(key);
    if (bucket === undefined || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > options.limit) {
      next(errors.rateLimited());
      return;
    }
    next();
  };
}
