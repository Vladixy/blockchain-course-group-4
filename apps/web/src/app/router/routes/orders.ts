import type { RouteRecordRaw } from "vue-router";

export const orderRoutes: RouteRecordRaw[] = [
  {
    path: "/orders",
    name: "orders",
    component: () => import("@/features/orders/pages/OrdersPage.vue"),
    meta: { title: "My orders", access: "member" },
  },
  {
    path: "/orders/:id",
    name: "order",
    component: () => import("@/features/orders/pages/OrderPage.vue"),
    meta: { title: "Order", access: "member" },
  },
];
