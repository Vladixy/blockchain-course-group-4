import type { LegalIdentity, PatchProfileRequest } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { authOf, handler, validated } from "../../http/middleware/request-context.ts";
import { listSellerReviews } from "../reviews/reviews.service.ts";
import * as service from "./profiles.service.ts";

export function profilesController(ctx: AppContext) {
  return {
    getProfile: handler(async (_req, res) => {
      res.json(
        await service.getPublicProfile(ctx, validated<{ address: string }>(res, "params").address),
      );
    }),
    listReviews: handler(async (_req, res) => {
      const { address } = validated<{ address: string }>(res, "params");
      res.json(await listSellerReviews(ctx, address, validated(res, "query")));
    }),
    patchProfile: handler(async (_req, res) => {
      res.json(
        await service.updateProfile(ctx, authOf(res), validated<PatchProfileRequest>(res, "body")),
      );
    }),
    getLegalIdentity: handler(async (_req, res) => {
      res.json(await service.getOwnLegalIdentity(ctx, authOf(res)));
    }),
    putLegalIdentity: handler(async (_req, res) => {
      res.json(
        await service.setOwnLegalIdentity(ctx, authOf(res), validated<LegalIdentity>(res, "body")),
      );
    }),
  };
}
