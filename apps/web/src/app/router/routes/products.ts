import type { RouteRecordRaw } from "vue-router";

export const productRoutes: RouteRecordRaw[] = [
  {
    path: "/products",
    name: "products",
    component: () => import("@/features/products/pages/ProductsPage.vue"),
    meta: { title: "Products", backdrop: "full" },
  },
  {
    path: "/products/:id",
    name: "product",
    component: () => import("@/features/products/pages/ProductPage.vue"),
    meta: { title: "Product" },
  },
  {
    path: "/me/products",
    name: "my-products",
    component: () => import("@/features/products/pages/MyProductsPage.vue"),
    meta: { title: "My products", access: "member" },
  },
  {
    path: "/me/products/new",
    name: "product-new",
    component: () => import("@/features/products/pages/ProductCreatePage.vue"),
    meta: { title: "New product", access: "member" },
  },
  {
    path: "/me/products/:id",
    name: "my-product",
    component: () => import("@/features/products/pages/MyProductPage.vue"),
    meta: { title: "Manage product", access: "member" },
  },
];
