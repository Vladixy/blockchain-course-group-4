import type { CreateOrderRequest, RejectOrderRequest } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { withTransaction } from "../../db/client.ts";
import { idempotent } from "../../http/middleware/idempotency.ts";
import { authOf, handler, validated } from "../../http/middleware/request-context.ts";
import * as service from "./requests.service.ts";

export function requestsController(ctx: AppContext) {
  return {
    create: handler(async (req, res) => {
      const auth = authOf(res);
      const input = validated<CreateOrderRequest>(res, "body");
      const result = await idempotent(ctx, req, res, 201, (tx) =>
        service.createRequest(ctx, tx, auth, input),
      );
      res.status(result.status).json(await service.viewAfter(ctx, auth, result.body.id));
    }),
    cancel: handler(async (req, res) => {
      const auth = authOf(res);
      const { id } = validated<{ id: string }>(res, "params");
      await idempotent(ctx, req, res, 200, (tx) => service.cancelRequest(ctx, tx, auth, id));
      res.json(await service.viewAfter(ctx, auth, id));
    }),
    reject: handler(async (req, res) => {
      const auth = authOf(res);
      const { id } = validated<{ id: string }>(res, "params");
      const { reason } = validated<RejectOrderRequest>(res, "body");
      await idempotent(ctx, req, res, 200, (tx) =>
        service.rejectRequest(ctx, tx, auth, id, reason),
      );
      res.json(await service.viewAfter(ctx, auth, id));
    }),
    remove: handler(async (_req, res) => {
      const auth = authOf(res);
      const { id } = validated<{ id: string }>(res, "params");
      await withTransaction(ctx.db, (tx) => service.deleteRequest(ctx, tx, auth, id));
      res.status(204).end();
    }),
  };
}
