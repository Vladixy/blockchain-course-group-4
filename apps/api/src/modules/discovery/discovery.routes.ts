import { Router } from "express";
import { API_ROUTES } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { handler } from "../../http/middleware/request-context.ts";
import * as service from "./discovery.service.ts";

export function discoveryController(ctx: AppContext) {
  return {
    health: handler(async (_req, res) => {
      const health = await service.getHealth(ctx);
      res.setHeader("Cache-Control", "no-store");
      res.status(health.ready ? 200 : 503).json(health);
    }),
    config: handler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(await service.getConfig(ctx));
    }),
  };
}

export function discoveryRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = discoveryController(ctx);
  router.get(API_ROUTES.health, controller.health);
  router.get(API_ROUTES.config, controller.config);
  return router;
}
