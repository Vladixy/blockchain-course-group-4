import type { RouteRecordRaw } from "vue-router";

export const agreementRecordRoutes: RouteRecordRaw[] = [
  {
    path: "/orders/:id/agreement-record",
    name: "agreement-record",
    component: () => import("@/features/agreement-record/pages/AgreementRecordPage.vue"),
    meta: { title: "Agreement record", access: "member" },
  },
];
