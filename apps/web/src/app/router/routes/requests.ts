import type { RouteRecordRaw } from "vue-router";

export const requestRoutes: RouteRecordRaw[] = [
  {
    path: "/listings/:id/request",
    name: "listing-request",
    component: () => import("@/features/requests/pages/RequestPage.vue"),
    meta: { title: "Private request", access: "member" },
  },
];
