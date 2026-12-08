import type { EventHandler } from "../indexed-event.ts";
import { text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

export const orderInvalidated: EventHandler = async (ctx, tx, event) => {
  await projections.markInvalidated(tx, ctx.manifest.deploymentId, text(event, "orderKey"));
};
