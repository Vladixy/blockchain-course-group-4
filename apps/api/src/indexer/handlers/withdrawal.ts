import type { EventHandler } from "../indexed-event.ts";
import { text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

export const withdrawal: EventHandler = async (ctx, tx, event) => {
  await projections.addWithdrawal(
    tx,
    ctx.manifest.deploymentId,
    text(event, "account"),
    text(event, "amountWei"),
  );
};
