import type { RouteRecordRaw } from "vue-router";

export const profileRoutes: RouteRecordRaw[] = [
  {
    path: "/me/profile",
    name: "my-profile",
    component: () => import("@/features/profiles/pages/MyProfilePage.vue"),
    meta: { title: "My profile", access: "member" },
  },
  {
    path: "/profiles/:address",
    name: "profile",
    component: () => import("@/features/profiles/pages/ProfilePage.vue"),
    meta: { title: "Profile" },
  },
];
