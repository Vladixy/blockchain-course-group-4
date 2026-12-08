import type { EventHandler, IndexedEvent } from "../indexed-event.ts";
import { deliverySubmitted } from "./delivery-submitted.ts";
import { disputeOpened } from "./dispute-opened.ts";
import { licenceGranted } from "./licence-granted.ts";
import { orderFunded } from "./order-funded.ts";
import { orderInvalidated } from "./order-invalidated.ts";
import { orderSettled } from "./order-settled.ts";
import { productActiveChanged } from "./product-active-changed.ts";
import { productPriceChanged } from "./product-price-changed.ts";
import { productPublished } from "./product-published.ts";
import { productPurchased } from "./product-purchased.ts";
import { withdrawal } from "./withdrawal.ts";

// keyed by ABI event name
export const EVENT_HANDLERS: Readonly<Record<string, EventHandler>> = {
  OrderInvalidated: orderInvalidated,
  OrderFunded: orderFunded,
  DeliverySubmitted: deliverySubmitted,
  DisputeOpened: disputeOpened,
  OrderSettled: orderSettled,
  LicenceGranted: licenceGranted,
  ProductPublished: productPublished,
  ProductPriceChanged: productPriceChanged,
  ProductActiveChanged: productActiveChanged,
  ProductPurchased: productPurchased,
  Withdrawal: withdrawal,
};

// key its history is read by
export function resourceKeyOf(event: IndexedEvent): string | null {
  const value =
    event.args["orderKey"] ??
    event.args["productKey"] ??
    event.args["resourceKey"] ??
    event.args["account"];
  return typeof value === "string" ? value : null;
}
