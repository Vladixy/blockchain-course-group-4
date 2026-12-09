import { Router } from "express";
import { z } from "zod";
import {
  API_ROUTES,
  createListingSchema,
  idParamSchema,
  listingSearchSchema,
  patchListingMediaSchema,
  patchListingSchema,
  uuidSchema,
} from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { validate } from "../../http/middleware/request-context.ts";
import { requireRead, requireWrite } from "../../http/middleware/session.ts";
import { listingsController } from "./listings.controller.ts";

export function listingsRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = listingsController(ctx);
  const id = validate("params", idParamSchema);
  router.get(API_ROUTES.listings, validate("query", listingSearchSchema), controller.search);
  router.get(API_ROUTES.myListings, ...requireRead(ctx), controller.mine);
  router.get(API_ROUTES.listing, id, controller.get);
  router.post(
    API_ROUTES.listings,
    ...requireWrite(ctx),
    validate("body", createListingSchema),
    controller.create
  );
  router.patch(
    API_ROUTES.listing,
    ...requireWrite(ctx),
    id,
    validate("body", patchListingSchema),
    controller.patch
  );
  router.delete(API_ROUTES.listing, ...requireWrite(ctx), id, controller.remove);
  const mediaItem = validate("params", z.object({ id: uuidSchema, mediaId: uuidSchema }));
  router.post(API_ROUTES.listingMedia, ...requireWrite(ctx), id, controller.addMedia);
  router.patch(
    API_ROUTES.listingMediaItem,
    ...requireWrite(ctx),
    mediaItem,
    validate("body", patchListingMediaSchema),
    controller.setCover
  );
  router.delete(API_ROUTES.listingMediaItem, ...requireWrite(ctx), mediaItem, controller.removeMedia);
  return router;
}
