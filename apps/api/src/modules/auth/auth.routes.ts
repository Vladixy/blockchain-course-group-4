import { Router } from "express";
import { API_ROUTES, challengeRequestSchema, verifyRequestSchema } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { rateLimit } from "../../http/middleware/rate-limit.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { requireAuth } from "../../http/middleware/session.ts";
import { authController } from "./auth.controller.ts";

const MINUTE_MS = 60_000;

export function authRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = authController(ctx);
  const attempts = rateLimit(ctx.mode, { name: "auth", limit: 30, windowMs: MINUTE_MS });
  router.post(
    API_ROUTES.authChallenges,
    attempts,
    validate("body", challengeRequestSchema),
    controller.createChallenge,
  );
  router.post(
    API_ROUTES.authVerify,
    attempts,
    validate("body", verifyRequestSchema),
    controller.verify,
  );
  router.get(API_ROUTES.authSession, requireAuth, controller.getSession);
  // no CSRF needed, origin check still applies
  router.post(API_ROUTES.authLogout, controller.logout);
  return router;
}
