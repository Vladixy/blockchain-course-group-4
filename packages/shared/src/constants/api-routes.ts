export const API_PREFIX = "/api/v1";
export const RPC_GATEWAY_PATH = "/rpc";

export const API_ROUTES = {
  health: "/health",
  config: "/config",
  authChallenges: "/auth/challenges",
  authVerify: "/auth/verify",
  authSession: "/auth/session",
  authLogout: "/auth/logout",
  profile: "/profiles/:address",
  profileReviews: "/profiles/:address/reviews",
  myProfile: "/me/profile",
  myLegalIdentity: "/me/legal-identity",
  listings: "/commission-listings",
  listing: "/commission-listings/:id",
  myListings: "/me/commission-listings",
  listingMedia: "/commission-listings/:id/media",
  listingMediaItem: "/commission-listings/:id/media/:mediaId",
  orders: "/orders",
  order: "/orders/:id",
  orderCancel: "/orders/:id/cancel-request",
  orderReject: "/orders/:id/reject",
  orderOffers: "/orders/:id/offers",
  orderSigningPayload: "/orders/:id/signing-payload",
  orderSignatures: "/orders/:id/signatures",
  orderAgreementRecord: "/orders/:id/agreement-record",
  orderDeliveries: "/orders/:id/deliveries",
  orderDeliveryDraft: "/orders/:id/deliveries/:deliveryId",
  orderDelivery: "/orders/:id/delivery",
  orderReviews: "/orders/:id/reviews",
  orderDisputes: "/orders/:id/disputes",
  disputes: "/disputes",
  dispute: "/disputes/:id",
  disputeEvidence: "/disputes/:id/evidence",
  disputeResolution: "/disputes/:id/resolution",
  products: "/products",
  product: "/products/:id",
  myProducts: "/me/products",
  productArtifacts: "/products/:id/artifacts",
  productFinalize: "/products/:id/finalize",
  myPurchases: "/me/purchases",
  myBalance: "/me/balance",
  file: "/files/:id",
  filePreview: "/files/:id/preview",
  fileDownload: "/files/:id/download",
  reports: "/reports",
  moderationReports: "/moderation/reports",
  moderationActions: "/moderation/actions",
} as const;
export type ApiRouteName = keyof typeof API_ROUTES;

export function apiPath(name: ApiRouteName, params: Record<string, string> = {}): string {
  const filled = API_ROUTES[name].replace(/:([A-Za-z]+)/g, (_match, key: string) => {
    const value = params[key];
    if (value === undefined) throw new Error(`Missing route parameter ${key} for ${name}`);
    return encodeURIComponent(value);
  });
  return `${API_PREFIX}${filled}`;
}
