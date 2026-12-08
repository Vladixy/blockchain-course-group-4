import { Router } from "express";
import { z } from "zod";
import { API_ROUTES, idParamSchema, uuidSchema } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { requireRead, requireWrite } from "../../http/middleware/session.ts";
import { deliveriesController } from "./deliveries.controller.ts";

export function deliveriesRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = deliveriesController(ctx);
  const id = validate("params", idParamSchema);
  router.post(API_ROUTES.orderDeliveries, ...requireWrite(ctx), id, controller.upload);
  router.get(API_ROUTES.orderDelivery, ...requireRead(ctx), id, controller.get);
  router.delete(
    API_ROUTES.orderDeliveryDraft,
    ...requireWrite(ctx),
    validate("params", z.object({ id: uuidSchema, deliveryId: uuidSchema })),
    controller.removeDraft,
  );
  return router;
}
