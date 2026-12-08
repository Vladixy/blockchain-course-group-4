import { Router } from "express";
import { z } from "zod";
import {
  API_ROUTES,
  createProductSchema,
  idParamSchema,
  patchProductSchema,
  productSearchSchema,
} from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { requireRead, requireWrite } from "../../http/middleware/session.ts";
import { productsController } from "./products.controller.ts";

export function productsRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = productsController(ctx);
  const id = validate("params", idParamSchema);
  const write = requireWrite(ctx);
  router.get(API_ROUTES.products, validate("query", productSearchSchema), controller.search);
  router.get(API_ROUTES.myProducts, ...requireRead(ctx), controller.mine);
  router.get(API_ROUTES.product, id, controller.get);
  router.post(
    API_ROUTES.products,
    ...write,
    validate("body", createProductSchema),
    controller.create,
  );
  router.patch(
    API_ROUTES.product,
    ...write,
    id,
    validate("body", patchProductSchema),
    controller.patch,
  );
  router.post(API_ROUTES.productArtifacts, ...write, id, controller.uploadArtifacts);
  router.post(
    API_ROUTES.productFinalize,
    ...write,
    id,
    validate("body", z.object({})),
    controller.finalize,
  );
  router.delete(API_ROUTES.product, ...write, id, controller.remove);
  return router;
}
