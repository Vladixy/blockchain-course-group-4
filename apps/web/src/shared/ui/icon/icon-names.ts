// each name needs a drawing in AppIcon.vue
export const ICON_NAMES = [
  "market",
  "commission",
  "product",
  "buying",
  "orders",
  "purchases",
  "selling",
  "listings",
  "stack",
  "disputes",
  "balance",
  "reports",
  "profile",
  "about",
  "account",
  "login",
  "logout",
  "menu",
  "close",
  "chevron",
] as const;

export type IconName = (typeof ICON_NAMES)[number];
