import { Router } from "express";
import {
  addressParamSchema,
  API_ROUTES,
  legalIdentitySchema,
  paginationQuerySchema,
  patchProfileSchema,
} from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { requireRead, requireWrite } from "../../http/middleware/session.ts";
import { profilesController } from "./profiles.controller.ts";

export function profilesRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = profilesController(ctx);
  router.get(API_ROUTES.profile, validate("params", addressParamSchema), controller.getProfile);
  router.get(
    API_ROUTES.profileReviews,
    validate("params", addressParamSchema),
    validate("query", paginationQuerySchema),
    controller.listReviews,
  );
  router.patch(
    API_ROUTES.myProfile,
    ...requireWrite(ctx),
    validate("body", patchProfileSchema),
    controller.patchProfile,
  );
  router.get(API_ROUTES.myLegalIdentity, ...requireRead(ctx), controller.getLegalIdentity);
  router.put(
    API_ROUTES.myLegalIdentity,
    ...requireWrite(ctx),
    validate("body", legalIdentitySchema),
    controller.putLegalIdentity,
  );
  return router;
}
