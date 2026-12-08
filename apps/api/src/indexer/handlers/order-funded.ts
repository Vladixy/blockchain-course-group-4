import { LICENCE_MODES } from "@group4/shared";
import type { EventHandler } from "../indexed-event.ts";
import { integer, text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

export const orderFunded: EventHandler = async (ctx, tx, event) => {
  const licenceMode = LICENCE_MODES[integer(event, "licenceMode")];
  if (licenceMode === undefined) throw new Error("OrderFunded carries an unknown licence mode");
  await projections.projectFunded(tx, ctx.manifest.deploymentId, {
    orderKey: text(event, "orderKey"),
    requestId: text(event, "requestId"),
    buyer: text(event, "buyer"),
    seller: text(event, "seller"),
    arbitrator: text(event, "arbitrator"),
    licenceMode,
    priceWei: text(event, "priceWei"),
    fundedAt: integer(event, "fundedAt"),
    deliveryDeadline: integer(event, "deliveryDeadline"),
    reviewDuration: integer(event, "reviewDuration"),
    arbitrationDuration: integer(event, "arbitrationDuration"),
  });
};
