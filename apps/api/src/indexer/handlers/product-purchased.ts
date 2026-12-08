import type { EventHandler } from "../indexed-event.ts";
import { integer, text } from "../indexed-event.ts";
import * as projections from "../projections.repository.ts";

export const productPurchased: EventHandler = async (ctx, tx, event) => {
  const deploymentId = ctx.manifest.deploymentId;
  const sellerCreditWei = text(event, "sellerCreditWei");
  const feeWei = text(event, "feeWei");
  const creator = await projections.insertPurchase(tx, deploymentId, {
    productKey: text(event, "productKey"),
    purchaser: text(event, "purchaser"),
    priceWei: text(event, "priceWei"),
    sellerCreditWei,
    feeWei,
    txHash: event.txHash,
    logIndex: event.logIndex,
    purchasedAt: integer(event, "purchasedAt"),
  });
  if (creator !== null) await projections.addCredit(tx, deploymentId, creator, sellerCreditWei);
  await projections.addCredit(tx, deploymentId, ctx.manifest.treasury, feeWei);
};
