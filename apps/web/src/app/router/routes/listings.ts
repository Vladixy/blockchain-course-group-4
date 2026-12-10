import type { RouteRecordRaw } from "vue-router";

export const listingRoutes: RouteRecordRaw[] = [
  {
    path: "/market",
    name: "market",
    component: () => import("@/features/listings/pages/MarketPage.vue"),
    meta: { title: "Commissions", backdrop: "full", keepOnQuery: true },
  },
  {
    path: "/listings/:id",
    name: "listing",
    component: () => import("@/features/listings/pages/ListingPage.vue"),
    meta: { title: "Listing" },
  },
  {
    path: "/me/listings",
    name: "my-listings",
    component: () => import("@/features/listings/pages/MyListingsPage.vue"),
    meta: { title: "My listings", access: "member" },
  },
  {
    path: "/me/listings/new",
    name: "listing-new",
    component: () => import("@/features/listings/pages/ListingEditPage.vue"),
    meta: { title: "New listing", access: "member" },
  },
  {
    path: "/me/listings/:id/edit",
    name: "listing-edit",
    component: () => import("@/features/listings/pages/ListingEditPage.vue"),
    // the page drops its one-off ?created=1 itself; that must not remount it
    meta: { title: "Edit listing", access: "member", keepOnQuery: true },
  },
];
