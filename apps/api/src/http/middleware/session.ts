import { timingSafeEqual } from "node:crypto";
import type { Request, RequestHandler } from "express";
import { HEADERS } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { resolveSession } from "../../modules/auth/auth.service.ts";
import { errors } from "../errors.ts";
import { authOf, setAuth } from "./request-context.ts";

export const SESSION_COOKIE = "g4_session";
export const CHALLENGE_COOKIE = "g4_challenge";

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (header === undefined) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return null;
}

export function cookieAttributes(ctx: AppContext, maxAgeSeconds: number): string {
  const secure = ctx.mode.cookieSecure ? "; Secure" : "";
  return `; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// exact origin, also covers challenge and verify
export function requireSameOrigin(ctx: AppContext): RequestHandler {
  return (req, _res, next) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
      next();
      return;
    }
    if (req.get("origin") !== ctx.config.publicOrigin) {
      next(
        errors.forbidden(
          "This request did not come from the application's origin",
          "ORIGIN_NOT_ALLOWED",
        ),
      );
      return;
    }
    next();
  };
}

// only sessions of the active deployment
export function loadSession(ctx: AppContext): RequestHandler {
  return (req, res, next) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token === null) {
      next();
      return;
    }
    resolveSession(ctx, token).then((auth) => {
      if (auth !== null) setAuth(res, auth);
      next();
    }, next);
  };
}

export const requireAuth: RequestHandler = (_req, res, next) => {
  try {
    authOf(res);
    next();
  } catch (error) {
    next(error);
  }
};

// rejects clients on a stale deployment
export function requireDeployment(ctx: AppContext): RequestHandler {
  return (req, _res, next) => {
    if (req.get(HEADERS.deployment)?.toLowerCase() !== ctx.manifest.deploymentId) {
      next(
        errors.conflict(
          "This request was made for a different deployment; reload the application",
          "DEPLOYMENT_MISMATCH",
        ),
      );
      return;
    }
    next();
  };
}

// session, CSRF token, deployment header
export function requireWrite(ctx: AppContext): RequestHandler[] {
  const csrf: RequestHandler = (req, res, next) => {
    try {
      const auth = authOf(res);
      const token = req.get(HEADERS.csrf) ?? "";
      if (!safeEqual(token, auth.csrfSecret))
        throw errors.forbidden("The CSRF token is missing or wrong", "CSRF_INVALID");
      next();
    } catch (error) {
      next(error);
    }
  };
  return [requireAuth, csrf, requireDeployment(ctx)];
}

export function requireRead(ctx: AppContext): RequestHandler[] {
  return [requireAuth, requireDeployment(ctx)];
}
