import { computed } from "vue";
import { session } from "@/features/auth";
import { chainClock } from "@/shared/chain";
import { attentionList } from "@/shared/composables";
import { ordersApi } from "../api/orders-api";
import { needsAction } from "./order-rows";

// first page only, same list the orders page opens with
const list = attentionList(() => {
  const user = session.value?.user;
  if (user === undefined || user.isArbitrator) return null;
  return ordersApi.list().then((page) => page.items);
});

export const refreshOrderAttention = list.refresh;
export const noteOrders = list.note;

export const ordersNeedingAction = computed(
  () => list.items.value.filter((order) => needsAction(order, chainClock.value.time)).length,
);
