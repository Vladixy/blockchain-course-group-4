import type { RouteRecordRaw } from "vue-router";

export const disputeRoutes: RouteRecordRaw[] = [
  {
    path: "/disputes",
    name: "disputes",
    component: () => import("@/features/disputes/pages/DisputesPage.vue"),
    meta: { title: "Disputes", access: "member" },
  },
  {
    path: "/disputes/:id",
    name: "dispute",
    component: () => import("@/features/disputes/pages/DisputePage.vue"),
    meta: { title: "Dispute", access: "member" },
  },
];
