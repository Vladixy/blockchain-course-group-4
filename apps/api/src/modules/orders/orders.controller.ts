import type { OrderListQuery } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { authOf, handler, validated } from "../../http/middleware/request-context.ts";
import * as service from "./orders.service.ts";

export function ordersController(ctx: AppContext) {
  return {
    list: handler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(await service.listOrders(ctx, authOf(res), validated<OrderListQuery>(res, "query")));
    }),
    get: handler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(
        await service.getOrder(ctx, authOf(res), validated<{ id: string }>(res, "params").id),
      );
    }),
  };
}
