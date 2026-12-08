import type { CreateOfferRequest, SubmitSignatureRequest } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { idempotent } from "../../http/middleware/idempotency.ts";
import { authOf, handler, validated } from "../../http/middleware/request-context.ts";
import { getOrder } from "../orders/orders.service.ts";
import * as service from "./offers.service.ts";

export function offersController(ctx: AppContext) {
  return {
    create: handler(async (req, res) => {
      const auth = authOf(res);
      const { id } = validated<{ id: string }>(res, "params");
      const input = validated<CreateOfferRequest>(res, "body");
      const result = await idempotent(ctx, req, res, 201, (tx) =>
        service.createOffer(ctx, tx, auth, id, input),
      );
      res.status(result.status).json(await getOrder(ctx, auth, id));
    }),
    signingPayload: handler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(
        await service.signingPayload(ctx, authOf(res), validated<{ id: string }>(res, "params").id),
      );
    }),
    sign: handler(async (req, res) => {
      const auth = authOf(res);
      const { id } = validated<{ id: string }>(res, "params");
      const input = validated<SubmitSignatureRequest>(res, "body");
      const result = await idempotent(ctx, req, res, 200, (tx) =>
        service.submitSignature(ctx, tx, auth, id, input),
      );
      res.status(result.status).json(result.body);
    }),
  };
}
