import { CHALLENGE_TTL_SECONDS, SESSION_TTL_SECONDS } from "@group4/shared";
import type { ChallengeRequest, VerifyRequest } from "@group4/shared";
import type { AppContext } from "../../context.ts";
import { authOf, handler, validated } from "../../http/middleware/request-context.ts";
import {
  CHALLENGE_COOKIE,
  cookieAttributes,
  readCookie,
  SESSION_COOKIE,
} from "../../http/middleware/session.ts";
import * as service from "./auth.service.ts";

export function authController(ctx: AppContext) {
  const clear = (name: string) => `${name}=${cookieAttributes(ctx, 0)}`;
  return {
    createChallenge: handler(async (_req, res) => {
      const { challenge, binding } = await service.createChallenge(
        ctx,
        validated<ChallengeRequest>(res, "body"),
      );
      res.setHeader(
        "Set-Cookie",
        `${CHALLENGE_COOKIE}=${binding}${cookieAttributes(ctx, CHALLENGE_TTL_SECONDS)}`,
      );
      res.status(201).json(challenge);
    }),
    verify: handler(async (req, res) => {
      const { session, token } = await service.verifyChallenge(
        ctx,
        validated<VerifyRequest>(res, "body"),
        readCookie(req, CHALLENGE_COOKIE),
        readCookie(req, SESSION_COOKIE),
      );
      res.setHeader("Set-Cookie", [
        `${SESSION_COOKIE}=${token}${cookieAttributes(ctx, SESSION_TTL_SECONDS)}`,
        clear(CHALLENGE_COOKIE),
      ]);
      res.json(session);
    }),
    getSession: handler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(await service.describeSession(ctx, authOf(res)));
    }),
    logout: handler(async (req, res) => {
      await service.logout(ctx, readCookie(req, SESSION_COOKIE));
      res.setHeader("Set-Cookie", clear(SESSION_COOKIE));
      res.status(204).end();
    }),
  };
}
