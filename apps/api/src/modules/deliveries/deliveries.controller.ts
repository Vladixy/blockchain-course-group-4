import type { AppContext } from "../../context.ts";
import { withTransaction } from "../../db/client.ts";
import { idempotent } from "../../http/middleware/idempotency.ts";
import { authOf, handler, validated } from "../../http/middleware/request-context.ts";
import { intakeDelivery } from "../../storage/artifact-intake.ts";
import * as service from "./deliveries.service.ts";

export function deliveriesController(ctx: AppContext) {
  return {
    upload: handler(async (req, res) => {
      const auth = authOf(res);
      const order = await service.requireUploadableOrder(
        ctx,
        auth,
        validated<{ id: string }>(res, "params").id
      );
      const upload = await intakeDelivery(ctx, req);
      try {
        // hashes only after storage and commit
        const result = await idempotent(
          ctx,
          req,
          res,
          201,
          (tx) => service.recordUpload(ctx, tx, auth, order, upload),
          upload.files
            // not the preview's hash: video encodes are not byte-reproducible across retries
            .map((entry) => `${entry.final.sha256}:${entry.previewMode}`)
            .join("|")
        );
        if (result.replayed) await upload.discard();
        res.status(result.status).json(result.body);
      } catch (error) {
        await upload.discard();
        throw error;
      }
    }),
    get: handler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(await service.getDelivery(ctx, authOf(res), validated<{ id: string }>(res, "params").id));
    }),
    removeDraft: handler(async (_req, res) => {
      const auth = authOf(res);
      const { id, deliveryId } = validated<{ id: string; deliveryId: string }>(res, "params");
      const outcome = await withTransaction(ctx.db, (tx) =>
        service.deleteDraft(ctx, tx, auth, id, deliveryId)
      );
      await service.eraseDeleted(ctx, outcome);
      res.status(204).end();
    }),
  };
}
