import { Router } from "express";
import { API_ROUTES } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { authOf, handler } from "../../http/middleware/request-context.ts";
import { requireRead } from "../../http/middleware/session.ts";
import * as service from "./purchases.service.ts";

export function purchasesController(ctx: AppContext) {
  return {
    purchases: handler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(await service.listPurchases(ctx, authOf(res)));
    }),
    balance: handler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(await service.getBalance(ctx, authOf(res)));
    }),
  };
}

export function purchasesRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = purchasesController(ctx);
  router.get(API_ROUTES.myPurchases, ...requireRead(ctx), controller.purchases);
  router.get(API_ROUTES.myBalance, ...requireRead(ctx), controller.balance);
  return router;
}
