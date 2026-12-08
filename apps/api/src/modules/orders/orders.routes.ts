import { Router } from "express";
import { API_ROUTES, idParamSchema, orderListQuerySchema } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { requireRead } from "../../http/middleware/session.ts";
import { ordersController } from "./orders.controller.ts";

export function ordersRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = ordersController(ctx);
  router.get(
    API_ROUTES.orders,
    ...requireRead(ctx),
    validate("query", orderListQuerySchema),
    controller.list,
  );
  router.get(
    API_ROUTES.order,
    ...requireRead(ctx),
    validate("params", idParamSchema),
    controller.get,
  );
  return router;
}
