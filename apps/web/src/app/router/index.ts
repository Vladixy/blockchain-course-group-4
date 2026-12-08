import { createRouter, createWebHistory } from "vue-router";
import { applyTitle, requireAccess } from "./guards";
import { agreementRecordRoutes } from "./routes/agreement-record";
import { authRoutes } from "./routes/auth";
import { disputeRoutes } from "./routes/disputes";
import { listingRoutes } from "./routes/listings";
import { moderationRoutes } from "./routes/moderation";
import { orderRoutes } from "./routes/orders";
import { productRoutes } from "./routes/products";
import { profileRoutes } from "./routes/profiles";
import { purchaseRoutes } from "./routes/purchases";
import { requestRoutes } from "./routes/requests";
import { notFoundRoute, siteRoutes } from "./routes/site";
import { withdrawalRoutes } from "./routes/withdrawals";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    ...siteRoutes,
    ...authRoutes,
    ...listingRoutes,
    ...requestRoutes,
    ...orderRoutes,
    ...agreementRecordRoutes,
    ...disputeRoutes,
    ...productRoutes,
    ...purchaseRoutes,
    ...withdrawalRoutes,
    ...profileRoutes,
    ...moderationRoutes,
    notFoundRoute,
  ],
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
});

router.beforeEach(requireAccess);
router.afterEach((to) => {
  applyTitle(to.meta.title);
});
