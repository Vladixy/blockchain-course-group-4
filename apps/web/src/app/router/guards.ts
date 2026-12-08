import type { NavigationGuard } from "vue-router";
import { APP_NAME } from "@group4/shared";
import { restoreSession, session, sessionReady } from "@/features/auth";

// ux only, server checks again
export type RouteAccess = "public" | "member" | "moderator";

declare module "vue-router" {
  interface RouteMeta {
    title: string;
    access?: RouteAccess;
    backdrop?: "full" | "dim";
    // remount would steal search field focus
    keepOnQuery?: boolean;
  }
}

export const requireAccess: NavigationGuard = async (to) => {
  if (!sessionReady.value) await restoreSession();
  const access = to.meta.access ?? "public";
  if (access === "public") return true;
  if (session.value === null) return { name: "login", query: { next: to.fullPath } };
  if (access === "moderator" && !session.value.user.isModerator) return { name: "not-found" };
  return true;
};

export function applyTitle(title: string): void {
  document.title = `${APP_NAME} ${title}`;
}
