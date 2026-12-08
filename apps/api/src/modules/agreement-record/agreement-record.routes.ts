import { Router } from "express";
import { API_ROUTES, idParamSchema } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { authOf, handler, validate, validated } from "../../http/middleware/request-context.ts";
import { requireRead } from "../../http/middleware/session.ts";
import { renderRecord } from "./agreement-record.renderer.ts";
import { buildRecord } from "./agreement-record.service.ts";

export function agreementRecordController(ctx: AppContext) {
  return {
    record: handler(async (req, res) => {
      const { id } = validated<{ id: string }>(res, "params");
      const record = await buildRecord(ctx, authOf(res), id);
      res.setHeader("Cache-Control", "no-store");
      if (req.accepts(["html", "json"]) === "json") {
        res.json(record);
        return;
      }
      // static document, loads and runs nothing
      res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
      res.type("html").send(renderRecord(record));
    }),
  };
}

export function agreementRecordRoutes(ctx: AppContext): Router {
  const router = Router();
  const controller = agreementRecordController(ctx);
  router.get(
    API_ROUTES.orderAgreementRecord,
    ...requireRead(ctx),
    validate("params", idParamSchema),
    controller.record,
  );
  return router;
}
