import type { RouteRecordRaw } from "vue-router";

export const siteRoutes: RouteRecordRaw[] = [
  {
    path: "/",
    name: "landing",
    component: () => import("@/features/site/pages/LandingPage.vue"),
    meta: { title: "Home", backdrop: "full" },
  },
  {
    path: "/about",
    name: "about",
    component: () => import("@/features/site/pages/AboutPage.vue"),
    meta: { title: "About" },
  },
];

// register last
export const notFoundRoute: RouteRecordRaw = {
  path: "/:pathMatch(.*)*",
  name: "not-found",
  component: () => import("@/features/site/pages/NotFoundPage.vue"),
  meta: { title: "Not found" },
};
