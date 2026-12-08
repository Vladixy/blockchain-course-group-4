import type { CreateProductRequest, PatchProductRequest, ProductSearch } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { withTransaction } from "../../db/client.ts";
import { idempotent } from "../../http/middleware/idempotency.ts";
import { authOf, handler, optionalAuth, validated } from "../../http/middleware/request-context.ts";
import { ifMatchVersion } from "../../http/pagination.ts";
import { intakeArtifacts } from "../../storage/artifact-intake.ts";
import { eraseDeleted } from "../files/files.service.ts";
import * as service from "./products.service.ts";

const idOf = (res: Parameters<typeof authOf>[0]) => validated<{ id: string }>(res, "params").id;

export function productsController(ctx: AppContext) {
  return {
    search: handler(async (_req, res) => {
      res.json(
        await service.searchProducts(
          ctx,
          optionalAuth(res),
          validated<ProductSearch>(res, "query"),
        ),
      );
    }),
    get: handler(async (_req, res) => {
      res.json(await service.getProduct(ctx, optionalAuth(res), idOf(res)));
    }),
    mine: handler(async (_req, res) => {
      res.json({
        items: await service.listOwnProducts(ctx, authOf(res)),
        indexedBlock: ctx.sync.indexedBlock,
      });
    }),
    create: handler(async (req, res) => {
      const auth = authOf(res);
      const input = validated<CreateProductRequest>(res, "body");
      const result = await idempotent(ctx, req, res, 201, (tx) =>
        service.createProduct(ctx, tx, auth, input),
      );
      res.status(result.status).json(await service.getProduct(ctx, auth, result.body.id));
    }),
    patch: handler(async (req, res) => {
      const input = validated<PatchProductRequest>(res, "body");
      res.json(await service.patchProduct(ctx, authOf(res), idOf(res), ifMatchVersion(req), input));
    }),
    uploadArtifacts: handler(async (req, res) => {
      const auth = authOf(res);
      const product = await service.requireArtifactUploadAllowed(ctx, auth, idOf(res));
      const upload = await intakeArtifacts(ctx, req);
      try {
        const result = await idempotent(
          ctx,
          req,
          res,
          201,
          (tx) => service.recordArtifacts(ctx, tx, auth, product, upload),
          `${upload.final?.sha256 ?? ""}:${upload.preview?.sha256 ?? ""}`,
        );
        if (result.replayed) await upload.discard();
        res.status(result.status).json(result.body);
      } catch (error) {
        await upload.discard();
        throw error;
      }
    }),
    finalize: handler(async (req, res) => {
      const auth = authOf(res);
      const result = await idempotent(ctx, req, res, 200, (tx) =>
        service.finalizeProduct(ctx, tx, auth, idOf(res)),
      );
      res.status(result.status).json(result.body);
    }),
    remove: handler(async (_req, res) => {
      const auth = authOf(res);
      const outcome = await withTransaction(ctx.db, (tx) =>
        service.deleteDraft(ctx, tx, auth, idOf(res)),
      );
      await eraseDeleted(ctx, outcome);
      res.status(204).end();
    }),
  };
}
