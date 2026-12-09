import type { CreateListingRequest, ListingSearch, PatchListingRequest } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { idempotent } from "../../http/middleware/idempotency.ts";
import { authOf, handler, optionalAuth, validated } from "../../http/middleware/request-context.ts";
import { ifMatchVersion } from "../../http/pagination.ts";
import * as media from "./listing-media.service.ts";
import * as service from "./listings.service.ts";

const idOf = (res: Parameters<typeof authOf>[0]) => validated<{ id: string }>(res, "params").id;

export function listingsController(ctx: AppContext) {
  return {
    search: handler(async (_req, res) => {
      res.json(await service.searchListings(ctx, validated<ListingSearch>(res, "query")));
    }),
    get: handler(async (_req, res) => {
      res.json(await service.getListing(ctx, optionalAuth(res), idOf(res)));
    }),
    mine: handler(async (_req, res) => {
      res.json({ items: await service.listOwnListings(ctx, authOf(res)) });
    }),
    create: handler(async (req, res) => {
      const input = validated<CreateListingRequest>(res, "body");
      const result = await idempotent(ctx, req, res, 201, (tx) =>
        service.createListing(ctx, tx, authOf(res), input)
      );
      res.status(result.status).json(result.body);
    }),
    patch: handler(async (req, res) => {
      const input = validated<PatchListingRequest>(res, "body");
      res.json(await service.updateListing(ctx, authOf(res), idOf(res), ifMatchVersion(req), input));
    }),
    remove: handler(async (_req, res) => {
      await service.deleteListing(ctx, authOf(res), idOf(res));
      res.status(204).end();
    }),
    addMedia: handler(async (req, res) => {
      res.status(201).json(await media.addMedia(ctx, authOf(res), idOf(res), req));
    }),
    setCover: handler(async (_req, res) => {
      const { id, mediaId } = validated<{ id: string; mediaId: string }>(res, "params");
      await media.setCover(ctx, authOf(res), id, mediaId);
      res.status(204).end();
    }),
    removeMedia: handler(async (_req, res) => {
      const { id, mediaId } = validated<{ id: string; mediaId: string }>(res, "params");
      await media.removeMedia(ctx, authOf(res), id, mediaId);
      res.status(204).end();
    }),
  };
}
