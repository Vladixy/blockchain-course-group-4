import { confirmMatchingUpload } from "../../modules/deliveries/deliveries.service.ts";
import type { EventHandler } from "../indexed-event.ts";
import { integer, text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

// on-chain hashes are the delivery; matching upload is confirmed
export const deliverySubmitted: EventHandler = async (ctx, tx, event) => {
  const contentHash = text(event, "contentHash");
  const manifestHash = text(event, "manifestHash");
  const order = await projections.projectDelivery(
    tx,
    ctx.manifest.deploymentId,
    text(event, "orderKey"),
    {
      contentHash,
      manifestHash,
      reviewDeadline: integer(event, "reviewDeadline"),
    },
  );
  if (order !== null)
    await confirmMatchingUpload(tx, order.id, order.seller_wallet, contentHash, manifestHash);
};
