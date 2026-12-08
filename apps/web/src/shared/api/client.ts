import { API_PREFIX, API_ROUTES, apiPath, HEADERS } from "@group4/shared";
import type { ApiErrorBody, ApiRouteName } from "@group4/shared";
import { runtimeConfig } from "@/shared/config/runtime-config";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId: string | null;

  constructor(
    status: number,
    code: string,
    message: string,
    details: unknown = null,
    requestId: string | null = null,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

type Params = Record<string, string>;
type Query = Record<string, string | number | undefined>;

let csrfToken: string | null = null;
let onSessionLost: (() => void) | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

// on 401 or deployment mismatch
export function onSessionEnded(handler: () => void): void {
  onSessionLost = handler;
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  return typeof value === "object" && value !== null && "error" in value;
}

function urlOf(route: ApiRouteName, params: Params, query: Query): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") search.set(name, String(value));
  }
  const text = search.toString();
  return text === "" ? apiPath(route, params) : `${apiPath(route, params)}?${text}`;
}

interface SendOptions {
  body?: unknown;
  form?: FormData;
  query?: Query;
  // idempotency key, reuse on retry
  key?: string;
  // sent as If-Match
  version?: number;
  accept?: string;
}

async function send<T>(
  method: string,
  route: ApiRouteName,
  params: Params,
  options: SendOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { accept: options.accept ?? "application/json" };
  const deploymentId = runtimeConfig.value?.deploymentId;
  if (deploymentId !== undefined) headers[HEADERS.deployment] = deploymentId;
  if (method !== "GET") {
    if (csrfToken !== null) headers[HEADERS.csrf] = csrfToken;
    headers[HEADERS.idempotency] = options.key ?? newIdempotencyKey();
  }
  if (options.version !== undefined) headers[HEADERS.ifMatch] = `"${options.version}"`;
  let body: BodyInit | undefined;
  if (options.form !== undefined) body = options.form;
  else if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(urlOf(route, params, options.query ?? {}), {
      method,
      headers,
      body,
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK",
      "The server cannot be reached. Check that it is running and try again.",
    );
  }
  if (response.status === 204) return undefined as T;
  const isJson = (response.headers.get("content-type") ?? "").includes("application/json");
  const parsed: unknown = isJson ? await response.json() : await response.text();
  if (response.ok) return parsed as T;

  if (isErrorBody(parsed)) {
    const { code, message, details, requestId } = parsed.error;
    if (response.status === 401 || code === "DEPLOYMENT_MISMATCH") onSessionLost?.();
    throw new ApiError(response.status, code, message, details, requestId ?? null);
  }
  throw new ApiError(response.status, "UNKNOWN", `The server answered ${response.status}`);
}

// all /api/v1 calls go through here
export const api = {
  get: <T>(route: ApiRouteName, params: Params = {}, query: Query = {}) =>
    send<T>("GET", route, params, { query }),
  getAs: <T>(route: ApiRouteName, params: Params, accept: string) =>
    send<T>("GET", route, params, { accept }),
  post: <T>(route: ApiRouteName, params: Params = {}, body: unknown = {}, key?: string) =>
    send<T>("POST", route, params, key === undefined ? { body } : { body, key }),
  put: <T>(route: ApiRouteName, params: Params, body: unknown) =>
    send<T>("PUT", route, params, { body }),
  patch: <T>(route: ApiRouteName, params: Params, body: unknown, version?: number) =>
    send<T>("PATCH", route, params, version === undefined ? { body } : { body, version }),
  remove: (route: ApiRouteName, params: Params) => send<undefined>("DELETE", route, params),
  upload: <T>(route: ApiRouteName, params: Params, form: FormData, key?: string) =>
    send<T>("POST", route, params, key === undefined ? { form } : { form, key }),
};

// session cookie authorizes it
export function fileUrl(kind: "preview" | "download", id: string): string {
  return apiPath(kind === "preview" ? "filePreview" : "fileDownload", { id });
}

export function healthUrl(): string {
  return `${API_PREFIX}${API_ROUTES.health}`;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong";
}
