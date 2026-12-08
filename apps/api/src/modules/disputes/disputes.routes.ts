import { Router } from "express";
import {
  API_ROUTES,
  createDisputeSchema,
  disputeListQuerySchema,
  idParamSchema,
  resolutionSchema,
} from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { requireRead, requireWrite } from "../../http/middleware/session.ts";
import { disputesController } from "./disputes.controller.ts";

export function disputesRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = disputesController(ctx);
  const id = validate("params", idParamSchema);
  const write = requireWrite(ctx);
  router.post(
    API_ROUTES.orderDisputes,
    ...write,
    id,
    validate("body", createDisputeSchema),
    controller.createDraft,
  );
  router.get(
    API_ROUTES.disputes,
    ...requireRead(ctx),
    validate("query", disputeListQuerySchema),
    controller.list,
  );
  router.get(API_ROUTES.dispute, ...requireRead(ctx), id, controller.get);
  router.post(API_ROUTES.disputeEvidence, ...write, id, controller.addEvidence);
  router.post(
    API_ROUTES.disputeResolution,
    ...write,
    id,
    validate("body", resolutionSchema),
    controller.prepareResolution,
  );
  return router;
}
