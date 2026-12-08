import type { EventHandler } from "../indexed-event.ts";
import { integer, text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

// unlocks arbitrator and party visibility
export const disputeOpened: EventHandler = async (ctx, tx, event) => {
  const reasonHash = text(event, "reasonHash");
  const arbitrationDeadline = integer(event, "arbitrationDeadline");
  const order = await projections.projectDisputeOpened(
    tx,
    ctx.manifest.deploymentId,
    text(event, "orderKey"),
    {
      reasonHash,
      depositWei: text(event, "depositWei"),
      arbitrationDeadline,
    },
  );
  if (order === null) return;
  await projections.activateDispute(tx, ctx.manifest.deploymentId, {
    orderId: order.id,
    opener: order.buyer_wallet,
    reasonHash,
    openedAt: integer(event, "openedAt"),
    arbitrationDeadline,
  });
};
