import type { EventHandler } from "../indexed-event.ts";
import { flag, text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

export const productActiveChanged: EventHandler = async (ctx, tx, event) => {
  await projections.setProductActive(
    tx,
    ctx.manifest.deploymentId,
    text(event, "productKey"),
    flag(event, "active"),
  );
};
