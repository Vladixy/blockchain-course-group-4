import type { RouteRecordRaw } from "vue-router";

export const moderationRoutes: RouteRecordRaw[] = [
  {
    path: "/moderation/reports",
    name: "moderation-reports",
    component: () => import("@/features/moderation/pages/ReportsPage.vue"),
    meta: { title: "Reports", access: "moderator" },
  },
];
