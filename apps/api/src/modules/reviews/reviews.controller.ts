import type { CreateReviewRequest } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { idempotent } from "../../http/middleware/idempotency.ts";
import { authOf, handler, validated } from "../../http/middleware/request-context.ts";
import * as service from "./reviews.service.ts";

export function reviewsController(ctx: AppContext) {
  return {
    create: handler(async (req, res) => {
      const auth = authOf(res);
      const { id } = validated<{ id: string }>(res, "params");
      const input = validated<CreateReviewRequest>(res, "body");
      const result = await idempotent(ctx, req, res, 201, (tx) =>
        service.createReview(ctx, tx, auth, id, input),
      );
      res.status(result.status).json(result.body);
    }),
  };
}
