import type { OrderRole } from "@group4/shared";
import type { OrderRow } from "./orders.repository.ts";

// arbitrator only after DisputeOpened is indexed
export function roleInOrder(order: OrderRow, wallet: string): OrderRole | null {
  if (order.buyer_wallet === wallet) return "BUYER";
  if (order.seller_wallet === wallet) return "SELLER";
  if (order.dispute_opened && order.arbitrator_wallet === wallet) return "ARBITRATOR";
  return null;
}

export function isParty(order: OrderRow, wallet: string): boolean {
  return order.buyer_wallet === wallet || order.seller_wallet === wallet;
}

// arbitrator loses access once settled
export function canViewOrder(order: OrderRow, wallet: string): boolean {
  const role = roleInOrder(order, wallet);
  if (role === null) return false;
  return role !== "ARBITRATOR" || order.chain_state === "DISPUTED";
}
