import { existsSync } from "node:fs";
import { join } from "node:path";
import express from "express";
import type { Express, RequestHandler } from "express";
import { API_PREFIX, API_ROUTES, RPC_GATEWAY_PATH } from "@group4/shared";
import type { AppContext } from "./context.ts";
import { accessLog } from "./http/middleware/access-log.ts";
import { errorHandler, notFoundHandler } from "./http/middleware/error-handler.ts";
import { rateLimit } from "./http/middleware/rate-limit.ts";
import { assignRequestId } from "./http/middleware/request-context.ts";
import { loadSession, requireSameOrigin } from "./http/middleware/session.ts";
import { agreementRecordRoutes } from "./modules/agreement-record/agreement-record.routes.ts";
import { authRoutes } from "./modules/auth/auth.routes.ts";
import { deliveriesRoutes } from "./modules/deliveries/deliveries.routes.ts";
import { discoveryRoutes } from "./modules/discovery/discovery.routes.ts";
import { disputesRoutes } from "./modules/disputes/disputes.routes.ts";
import { filesRoutes } from "./modules/files/files.routes.ts";
import { listingsRoutes } from "./modules/listings/listings.routes.ts";
import { moderationRoutes } from "./modules/moderation/moderation.routes.ts";
import { offersRoutes } from "./modules/offers/offers.routes.ts";
import { ordersRoutes } from "./modules/orders/orders.routes.ts";
import { productsRoutes } from "./modules/products/products.routes.ts";
import { profilesRoutes } from "./modules/profiles/profiles.routes.ts";
import { purchasesRoutes } from "./modules/purchases/purchases.routes.ts";
import { requestsRoutes } from "./modules/requests/requests.routes.ts";
import { reviewsRoutes } from "./modules/reviews/reviews.routes.ts";
import { rpcGatewayRoutes } from "./modules/rpc-gateway/rpc-gateway.routes.ts";

const JSON_BODY_LIMIT = "100kb";
const MINUTE_MS = 60_000;
const ALWAYS_SERVED: readonly string[] = [API_ROUTES.health, API_ROUTES.config];

// own files and the node only
function securityHeaders(ctx: AppContext): RequestHandler {
  const connect = ctx.mode.rpcGatewayEnabled ? "'self'" : `'self' ${ctx.config.rpcUrl}`;
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src ${connect} blob:`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
  return (_req, res, next) => {
    res.setHeader("Content-Security-Policy", policy);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  };
}

// halted: health and config only, for the ui
function failClosed(ctx: AppContext): RequestHandler {
  return (req, _res, next) => {
    if (ALWAYS_SERVED.includes(req.path)) {
      next();
      return;
    }
    try {
      ctx.sync.assertServing();
      next();
    } catch (error) {
      next(error);
    }
  };
}

function apiRouter(ctx: AppContext): express.Router {
  const router = express.Router();
  router.use(rateLimit(ctx.mode, { name: "api", limit: ctx.config.apiRateLimit, windowMs: MINUTE_MS }));
  router.use(failClosed(ctx));
  router.use(requireSameOrigin(ctx));
  router.use(express.json({ limit: JSON_BODY_LIMIT }));
  router.use(loadSession(ctx));

  router.use(discoveryRoutes(ctx));
  router.use(authRoutes(ctx));
  router.use(profilesRoutes(ctx));
  router.use(listingsRoutes(ctx));
  // sub-resources before generic order routes
  router.use(requestsRoutes(ctx));
  router.use(offersRoutes(ctx));
  router.use(agreementRecordRoutes(ctx));
  router.use(deliveriesRoutes(ctx));
  router.use(reviewsRoutes(ctx));
  router.use(disputesRoutes(ctx));
  router.use(ordersRoutes(ctx));
  router.use(productsRoutes(ctx));
  router.use(purchasesRoutes(ctx));
  router.use(filesRoutes(ctx));
  router.use(moderationRoutes(ctx));
  router.use(notFoundHandler);
  return router;
}

export function createApp(ctx: AppContext): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", ctx.mode.trustProxy ? "loopback" : false);
  app.set("etag", false);
  app.use(assignRequestId);
  app.use(accessLog(ctx));
  app.use(securityHeaders(ctx));

  app.use(rpcGatewayRoutes(ctx));
  app.use(API_PREFIX, apiRouter(ctx));

  const dist = ctx.config.webDistDir;
  const indexFile = join(dist, "index.html");
  app.use(express.static(dist, { index: false, maxAge: "1h", fallthrough: true }));
  app.get(/.*/, (req, res, next) => {
    if (req.path === RPC_GATEWAY_PATH || !existsSync(indexFile)) {
      next();
      return;
    }
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(indexFile);
  });
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
