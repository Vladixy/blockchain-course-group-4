import { Router } from "express";
import { API_ROUTES, idParamSchema } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { filesController } from "./files.controller.ts";

export function filesRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = filesController(ctx);
  const id = validate("params", idParamSchema);
  // no requireAuth: product previews are public
  router.get(API_ROUTES.file, id, controller.meta);
  router.get(API_ROUTES.filePreview, id, controller.preview);
  router.get(API_ROUTES.fileDownload, id, controller.download);
  return router;
}
