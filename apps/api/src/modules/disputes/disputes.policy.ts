import type { OrderRole } from "@group4/shared";
import type { OrderRow } from "../orders/orders.service.ts";
import type { DisputeRow } from "./disputes.repository.ts";

// seller and arbitrator only after DisputeOpened
export function roleInCase(order: OrderRow, dispute: DisputeRow, wallet: string): OrderRole | null {
  if (wallet === order.buyer_wallet) return dispute.status === "ABANDONED" ? null : "BUYER";
  const confirmed = order.dispute_opened;
  if (wallet === order.seller_wallet) return confirmed ? "SELLER" : null;
  if (wallet === order.arbitrator_wallet) return confirmed ? "ARBITRATOR" : null;
  return null;
}
