import type { RouteRecordRaw } from "vue-router";

export const withdrawalRoutes: RouteRecordRaw[] = [
  {
    path: "/me/balance",
    name: "balance",
    component: () => import("@/features/withdrawals/pages/BalancePage.vue"),
    meta: { title: "Balance", access: "member" },
  },
];
