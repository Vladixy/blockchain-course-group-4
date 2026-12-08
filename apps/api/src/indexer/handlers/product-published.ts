import { ZERO_HASH } from "@group4/shared";
import { fileSystemReport } from "../../modules/moderation/moderation.service.ts";
import { setProductHidden } from "../../modules/products/products.service.ts";
import type { EventHandler } from "../indexed-event.ts";
import { text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

const DUPLICATE_REASON =
  "Filed automatically: this ready-made product has the same content hash as a commission delivery " +
  "whose terms do not allow the creator to sell it. The product was hidden until a moderator decides.";

export const productPublished: EventHandler = async (ctx, tx, event) => {
  const deploymentId = ctx.manifest.deploymentId;
  const source = text(event, "sourceOrderKey");
  const sourceOrderKey = source === ZERO_HASH ? null : source;
  const creator = text(event, "creator");
  const contentHash = text(event, "contentHash");
  const product = await projections.projectPublished(tx, deploymentId, {
    productKey: text(event, "productKey"),
    productId: text(event, "productId"),
    creator,
    sourceOrderKey,
    contentHash,
    previewHash: text(event, "previewHash"),
    manifestHash: text(event, "manifestHash"),
    metadataHash: text(event, "metadataHash"),
    priceWei: text(event, "priceWei"),
    publishedAt: event.blockTime,
  });
  if (sourceOrderKey !== null) {
    await projections.markOrderProductPublished(tx, deploymentId, sourceOrderKey);
    return;
  }
  // contract can't see earlier delivery terms
  if (await projections.repeatsIneligibleDelivery(tx, deploymentId, contentHash, creator)) {
    await setProductHidden(ctx, tx, product.id, true);
    await fileSystemReport(ctx, tx, product.id, DUPLICATE_REASON);
  }
};
