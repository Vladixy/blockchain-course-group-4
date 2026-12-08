import { Router } from "express";
import { z } from "zod";
import { API_ROUTES, createOrderSchema, idParamSchema, rejectOrderSchema } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { requireWrite } from "../../http/middleware/session.ts";
import { requestsController } from "./requests.controller.ts";

export function requestsRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = requestsController(ctx);
  const id = validate("params", idParamSchema);
  const write = requireWrite(ctx);
  router.post(API_ROUTES.orders, ...write, validate("body", createOrderSchema), controller.create);
  router.post(
    API_ROUTES.orderCancel,
    ...write,
    id,
    validate("body", z.object({})),
    controller.cancel,
  );
  router.post(
    API_ROUTES.orderReject,
    ...write,
    id,
    validate("body", rejectOrderSchema),
    controller.reject,
  );
  router.delete(API_ROUTES.order, ...write, id, controller.remove);
  return router;
}
