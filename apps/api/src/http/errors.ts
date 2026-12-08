import type { ErrorCode } from "@group4/shared";

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errors = {
  badRequest: (message: string, code: ErrorCode = "BAD_REQUEST", details = {}) =>
    new AppError(400, code, message, details),
  unauthenticated: (message = "Sign in with your wallet first") =>
    new AppError(401, "UNAUTHENTICATED", message),
  forbidden: (message: string, code: ErrorCode = "FORBIDDEN") => new AppError(403, code, message),
  // also for others' private resources, hides existence
  notFound: (message = "Not found") => new AppError(404, "NOT_FOUND", message),
  conflict: (message: string, code: ErrorCode = "STATE_CONFLICT", details = {}) =>
    new AppError(409, code, message, details),
  tooLarge: (message: string, details = {}) =>
    new AppError(413, "FILE_TOO_LARGE", message, details),
  quotaExceeded: (message: string, details = {}) =>
    new AppError(413, "QUOTA_EXCEEDED", message, details),
  unsupported: (message: string) => new AppError(415, "UNSUPPORTED_FILE", message),
  unprocessable: (message: string, code: ErrorCode = "VALIDATION_FAILED", details = {}) =>
    new AppError(422, code, message, details),
  rateLimited: (message = "Too many requests; try again later") =>
    new AppError(429, "RATE_LIMITED", message),
  unavailable: (message: string, code: ErrorCode = "CHAIN_UNAVAILABLE") =>
    new AppError(503, code, message),
};
