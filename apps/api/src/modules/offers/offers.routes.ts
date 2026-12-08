import { Router } from "express";
import {
  API_ROUTES,
  createOfferSchema,
  idParamSchema,
  submitSignatureSchema,
} from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { requireRead, requireWrite } from "../../http/middleware/session.ts";
import { offersController } from "./offers.controller.ts";

export function offersRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = offersController(ctx);
  const id = validate("params", idParamSchema);
  router.post(
    API_ROUTES.orderOffers,
    ...requireWrite(ctx),
    id,
    validate("body", createOfferSchema),
    controller.create,
  );
  router.get(API_ROUTES.orderSigningPayload, ...requireRead(ctx), id, controller.signingPayload);
  router.post(
    API_ROUTES.orderSignatures,
    ...requireWrite(ctx),
    id,
    validate("body", submitSignatureSchema),
    controller.sign,
  );
  return router;
}
