import type { InjectionKey, Ref } from "vue";

// window edge
export type SideNavSide = "start" | "end";

export interface SideNavContext {
  // labels showing: expanded or drawer open
  readonly open: Readonly<Ref<boolean>>;
  // phone drawer, no hover
  readonly compact: Readonly<Ref<boolean>>;
  expand(): void;
}

export interface SideNavGroupContext {
  // active: child is the current page
  report(child: symbol, active: boolean): void;
}

export const sideNavKey: InjectionKey<SideNavContext> = Symbol("side-nav");
export const sideNavGroupKey: InjectionKey<SideNavGroupContext> = Symbol("side-nav-group");

// numbers stay in tokens.css only
export function tokenValue(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// `140ms` or `0.2s` to ms
export function tokenTime(name: string): number {
  const raw = tokenValue(name);
  const amount = Number.parseFloat(raw);
  if (Number.isNaN(amount)) return 0;
  return raw.endsWith("ms") ? amount : amount * 1000;
}
