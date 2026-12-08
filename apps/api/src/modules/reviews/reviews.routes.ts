import { Router } from "express";
import { API_ROUTES, createReviewSchema, idParamSchema } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { requireWrite } from "../../http/middleware/session.ts";
import { reviewsController } from "./reviews.controller.ts";

export function reviewsRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = reviewsController(ctx);
  router.post(
    API_ROUTES.orderReviews,
    ...requireWrite(ctx),
    validate("params", idParamSchema),
    validate("body", createReviewSchema),
    controller.create,
  );
  return router;
}
