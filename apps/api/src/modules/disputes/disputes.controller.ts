import { evidenceFieldsSchema } from "@group4/shared";
import type { CreateDisputeRequest, ResolutionRequest } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { errors } from "../../http/errors.ts";
import { idempotent } from "../../http/middleware/idempotency.ts";
import { authOf, handler, validated } from "../../http/middleware/request-context.ts";
import { intakeEvidence } from "../../storage/artifact-intake.ts";
import * as service from "./disputes.service.ts";

const idOf = (res: Parameters<typeof authOf>[0]) => validated<{ id: string }>(res, "params").id;

export function disputesController(ctx: AppContext) {
  return {
    createDraft: handler(async (req, res) => {
      const auth = authOf(res);
      const { reason } = validated<CreateDisputeRequest>(res, "body");
      const result = await idempotent(ctx, req, res, 201, (tx) =>
        service.createDraft(ctx, tx, auth, idOf(res), reason),
      );
      res.status(result.status).json(result.body);
    }),
    list: handler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(await service.listDisputes(ctx, authOf(res), validated(res, "query")));
    }),
    get: handler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(await service.getDispute(ctx, authOf(res), idOf(res)));
    }),
    addEvidence: handler(async (req, res) => {
      const auth = authOf(res);
      const id = idOf(res);
      await service.requireEvidenceAllowed(ctx, auth, id);
      const upload = await intakeEvidence(ctx, req);
      try {
        const fields = evidenceFieldsSchema.safeParse(upload.fields);
        if (!fields.success)
          throw errors.unprocessable("Evidence needs a text of 1 to 4,000 characters");
        const result = await idempotent(
          ctx,
          req,
          res,
          201,
          (tx) => service.addEvidence(ctx, tx, auth, id, fields.data.text, upload),
          `${fields.data.text}:${upload.final?.sha256 ?? ""}`,
        );
        if (result.replayed) await upload.discard();
        res.status(result.status).json(await service.getDispute(ctx, auth, id));
      } catch (error) {
        await upload.discard();
        throw error;
      }
    }),
    prepareResolution: handler(async (req, res) => {
      const auth = authOf(res);
      const input = validated<ResolutionRequest>(res, "body");
      const result = await idempotent(ctx, req, res, 201, (tx) =>
        service.prepareResolution(ctx, tx, auth, idOf(res), input),
      );
      res.status(result.status).json(result.body);
    }),
  };
}
