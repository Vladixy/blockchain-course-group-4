import express, { Router } from "express";
import { RPC_GATEWAY_PATH } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { errors } from "../../http/errors.ts";
import { rateLimit } from "../../http/middleware/rate-limit.ts";
import { handler } from "../../http/middleware/request-context.ts";
import { relay } from "./rpc-gateway.service.ts";

const MAX_BODY = "256kb";
const MINUTE_MS = 60_000;

// outside /api/v1; 404 in local mode
export function rpcGatewayRoutes(ctx: AppContext): Router {
  const router = Router();
  if (!ctx.mode.rpcGatewayEnabled) {
    router.all(RPC_GATEWAY_PATH, (_req, _res, next) => {
      next(errors.notFound());
    });
    return router;
  }
  router.post(
    RPC_GATEWAY_PATH,
    rateLimit(ctx.mode, { name: "rpc", limit: 1200, windowMs: MINUTE_MS }),
    express.json({ limit: MAX_BODY, type: () => true }),
    handler(async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(await relay(ctx, req.body));
    }),
  );
  return router;
}
