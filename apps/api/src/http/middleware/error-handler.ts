import type { ErrorRequestHandler, RequestHandler } from "express";
import type { ApiErrorBody } from "@group4/shared";
import { AppError, errors } from "../errors.ts";
import { requestIdOf } from "./request-context.ts";

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(errors.notFound());
};

function isBodyParserError(error: unknown): error is { status: number; type: string } {
  return typeof error === "object" && error !== null && "type" in error && "status" in error;
}

// never leak paths, keys or stacks
export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  let appError: AppError;
  if (error instanceof AppError) {
    appError = error;
  } else if (isBodyParserError(error) && error.type === "entity.too.large") {
    appError = errors.tooLarge("The request body is too large");
  } else if (isBodyParserError(error) && error.status === 400) {
    appError = errors.badRequest("The request body is not valid JSON");
  } else {
    console.error(
      `[${requestIdOf(res)}] unexpected error:`,
      error instanceof Error ? error.message : "unknown",
    );
    appError = new AppError(500, "INTERNAL", "Something went wrong on the server");
  }
  const body: ApiErrorBody = {
    error: {
      code: appError.code,
      message: appError.message,
      details: appError.details,
      requestId: requestIdOf(res),
    },
  };
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(appError.status).json(body);
};
