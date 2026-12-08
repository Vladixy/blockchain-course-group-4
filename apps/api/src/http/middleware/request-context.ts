import { randomUUID } from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { z } from "zod";
import { errors } from "../errors.ts";

export interface AuthContext {
  sessionId: string;
  userId: string;
  wallet: string;
  csrfSecret: string;
  isModerator: boolean;
  expiresAt: Date;
}

// read only through these accessors
interface Locals {
  requestId?: string;
  auth?: AuthContext;
  body?: unknown;
  params?: unknown;
  query?: unknown;
}

function locals(res: Response): Locals {
  // this module owns every key
  return res.locals as Locals;
}

export const assignRequestId: RequestHandler = (_req, res, next) => {
  locals(res).requestId = randomUUID();
  next();
};

export function requestIdOf(res: Response): string {
  return locals(res).requestId ?? "unknown";
}

export function setAuth(res: Response, auth: AuthContext): void {
  locals(res).auth = auth;
}

export function optionalAuth(res: Response): AuthContext | null {
  return locals(res).auth ?? null;
}

export function authOf(res: Response): AuthContext {
  const auth = locals(res).auth;
  if (auth === undefined) throw errors.unauthenticated();
  return auth;
}

type Source = "body" | "params" | "query";

export function validate(source: Source, schema: z.ZodType): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const raw: unknown =
      source === "body" ? req.body : source === "params" ? req.params : req.query;
    const parsed = schema.safeParse(raw ?? {});
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));
      // bad body is 422, bad params/query 400
      next(
        source === "body"
          ? errors.unprocessable("The request body is not valid", "VALIDATION_FAILED", { issues })
          : errors.badRequest("The request is malformed", "BAD_REQUEST", { issues }),
      );
      return;
    }
    locals(res)[source] = parsed.data;
    next();
  };
}

// T must be the schema's output type
export function validated<T>(res: Response, source: Source): T {
  return locals(res)[source] as T;
}

type AsyncHandler = (req: Request, res: Response) => Promise<void>;

// rejections reach error middleware
export function handler(work: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    work(req, res).catch(next);
  };
}
