import { SETTLEMENT_OUTCOMES, ZERO_ADDRESS } from "@group4/shared";
import type { EventHandler } from "../indexed-event.ts";
import { flag, integer, text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

export const orderSettled: EventHandler = async (ctx, tx, event) => {
  const deploymentId = ctx.manifest.deploymentId;
  const outcome = SETTLEMENT_OUTCOMES[integer(event, "outcome")];
  if (outcome === undefined) throw new Error("OrderSettled carries an unknown outcome");
  const recipient = text(event, "depositRecipient");
  const depositRecipient = recipient === ZERO_ADDRESS ? null : recipient;
  const settled = {
    outcome,
    buyerRefundWei: text(event, "buyerRefundWei"),
    sellerCreditWei: text(event, "sellerCreditWei"),
    feeWei: text(event, "feeWei"),
    licenceGranted: flag(event, "licenceGranted"),
    resolutionHash: text(event, "resolutionHash"),
    depositRecipient,
    depositWei: text(event, "depositWei"),
    settledAt: integer(event, "settledAt"),
  };
  const order = await projections.projectSettled(
    tx,
    deploymentId,
    text(event, "orderKey"),
    settled,
  );
  await projections.addCredit(tx, deploymentId, ctx.manifest.treasury, settled.feeWei);
  if (depositRecipient !== null)
    await projections.addCredit(tx, deploymentId, depositRecipient, settled.depositWei);
  if (order === null) return;
  await projections.addCredit(tx, deploymentId, order.buyer_wallet, settled.buyerRefundWei);
  await projections.addCredit(tx, deploymentId, order.seller_wallet, settled.sellerCreditWei);
  await projections.closeDispute(
    tx,
    order.id,
    outcome === "ARBITRATION_TIMEOUT" ? "TIMED_OUT" : "RESOLVED",
  );
};
