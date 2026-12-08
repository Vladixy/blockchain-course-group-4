import type { EventHandler } from "../indexed-event.ts";
import { text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

export const productPriceChanged: EventHandler = async (ctx, tx, event) => {
  await projections.setProductPrice(
    tx,
    ctx.manifest.deploymentId,
    text(event, "productKey"),
    text(event, "newPriceWei"),
  );
};
