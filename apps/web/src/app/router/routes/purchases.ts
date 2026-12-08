import type { RouteRecordRaw } from "vue-router";

export const purchaseRoutes: RouteRecordRaw[] = [
  {
    path: "/me/purchases",
    name: "purchases",
    component: () => import("@/features/purchases/pages/PurchasesPage.vue"),
    meta: { title: "Purchases", access: "member" },
  },
];
