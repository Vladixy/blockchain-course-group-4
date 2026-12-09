import { randomUUID } from "node:crypto";
import { request as httpRequest } from "node:http";
import { Contract, Wallet } from "ethers";
import type { ContractTransactionReceipt, ContractTransactionResponse } from "ethers";
import { API_ROUTES, apiPath, HEADERS } from "@group4/shared";
import type { ApiErrorBody, ApiRouteName, ChallengeDto, SessionDto } from "@group4/shared";
import { MARKETPLACE_ABI } from "@group4/shared/abi/marketplace-abi";
import type { FreelanceMarketplace } from "@group4/shared/abi/FreelanceMarketplace";
import { demoAccount } from "@group4/shared/demo-accounts";
import type { DemoAccountKey } from "@group4/shared/demo-accounts";
import type { TestApp } from "./environment.ts";

export interface ApiResponse<T> {
  status: number;
  body: T;
  headers: Headers;
  /** The error body, when the status is 4xx or 5xx. */
  error: ApiErrorBody["error"] | null;
}

export interface RequestOptions {
  body?: unknown;
  form?: FormData;
  query?: Record<string, string | number>;
  headers?: Record<string, string>;
  /** Idempotency key; a fresh one is generated for every write unless given. */
  key?: string;
  /** Send no Origin header, or another one. */
  origin?: string | null;
  /** Leave out the CSRF header or the deployment header. */
  omit?: ("csrf" | "deployment")[];
  accept?: string;
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  return typeof value === "object" && value !== null && "error" in value;
}

const REQUEST_TIMEOUT_MS = 30_000;
let loopbackCounter = 0;

/**
 * Each test user connects from its own loopback address (127.0.0.2 to 127.0.0.250), the way
 * separate people reach the server from separate machines. Per-client limits such as the
 * sign-in attempt limit then apply per user, as they would in a real deployment.
 */
function nextLoopbackAddress(): string {
  loopbackCounter = (loopbackCounter % 249) + 1;
  return `127.0.0.${loopbackCounter + 1}`;
}

interface RawResponse {
  status: number;
  headers: Headers;
  body: Buffer;
}

/** One HTTP exchange over a fresh connection from the given local address. */
function exchange(
  url: URL,
  method: string,
  headers: Record<string, string>,
  body: Buffer | undefined,
  localAddress: string
) {
  return new Promise<RawResponse>((resolve, reject) => {
    const request = httpRequest(
      url,
      {
        method,
        headers,
        localAddress,
        agent: false,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("error", reject);
        response.on("end", () => {
          const received = new Headers();
          const raw = response.rawHeaders;
          for (let i = 0; i + 1 < raw.length; i += 2) {
            const name = raw[i];
            const value = raw[i + 1];
            if (name !== undefined && value !== undefined) received.append(name, value);
          }
          resolve({
            status: response.statusCode ?? 0,
            headers: received,
            body: Buffer.concat(chunks),
          });
        });
      }
    );
    request.on("error", reject);
    request.end(body);
  });
}

/**
 * One browser profile: a cookie jar, a CSRF token, and a wallet. It talks to the API exactly as
 * the frontend does and sends its own transactions to the contract.
 */
export class TestUser {
  readonly app: TestApp;
  readonly wallet: Wallet;
  readonly address: string;
  readonly contract: FreelanceMarketplace;
  private readonly cookies = new Map<string, string>();
  /** The loopback address this browser profile connects from. */
  readonly clientAddress = nextLoopbackAddress();
  session: SessionDto | null = null;

  constructor(app: TestApp, privateKey: string) {
    this.app = app;
    this.wallet = new Wallet(privateKey, app.ctx.chain.provider);
    this.address = this.wallet.address.toLowerCase();
    this.contract = new Contract(
      app.ctx.manifest.contractAddress,
      MARKETPLACE_ABI,
      this.wallet
    ) as unknown as FreelanceMarketplace;
  }

  static demo(app: TestApp, key: DemoAccountKey): TestUser {
    return new TestUser(app, demoAccount(key).privateKey);
  }

  /** A brand-new funded wallet that is not one of the demo accounts. */
  static async fresh(app: TestApp, ethWei = 10n ** 19n): Promise<TestUser> {
    const user = new TestUser(app, Wallet.createRandom().privateKey);
    const operator = await app.ctx.chain.provider.getSigner(0);
    await (await operator.sendTransaction({ to: user.address, value: ethWei })).wait();
    return user;
  }

  /**
   * The same browser profile talking to another application instance of the same deployment:
   * same wallet, same cookies, same session. Sessions live in the shared database.
   */
  withApp(app: TestApp): TestUser {
    const twin = new TestUser(app, this.wallet.privateKey);
    for (const [name, value] of this.cookies) twin.setCookie(name, value);
    twin.session = this.session;
    return twin;
  }

  cookie(name: string): string | undefined {
    return this.cookies.get(name);
  }

  setCookie(name: string, value: string | null): void {
    if (value === null) this.cookies.delete(name);
    else this.cookies.set(name, value);
  }

  private storeCookies(headers: Headers): void {
    for (const line of headers.getSetCookie()) {
      const [pair] = line.split(";");
      const index = pair?.indexOf("=") ?? -1;
      if (pair === undefined || index < 1) continue;
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      if (value === "" || /max-age=0/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async request<T = unknown>(
    method: string,
    path: string,
    options: RequestOptions = {}
  ): Promise<ApiResponse<T>> {
    const url = new URL(path, this.app.baseUrl);
    for (const [name, value] of Object.entries(options.query ?? {}))
      url.searchParams.set(name, String(value));
    const headers: Record<string, string> = { accept: options.accept ?? "application/json" };
    if (options.origin !== null) headers["origin"] = options.origin ?? this.app.origin;
    if (this.cookies.size > 0) headers["cookie"] = [...this.cookies].map(([n, v]) => `${n}=${v}`).join("; ");
    if (!options.omit?.includes("deployment"))
      headers[HEADERS.deployment] = this.app.ctx.manifest.deploymentId;
    if (this.session !== null && !options.omit?.includes("csrf"))
      headers[HEADERS.csrf] = this.session.csrfToken;
    if (method !== "GET") headers[HEADERS.idempotency] = options.key ?? randomUUID();
    let body: Buffer | undefined;
    if (options.form !== undefined) {
      // Let the platform encode the multipart body exactly as a browser's fetch would.
      const encoded = new Response(options.form);
      headers["content-type"] = encoded.headers.get("content-type") ?? "multipart/form-data";
      body = Buffer.from(await encoded.arrayBuffer());
    } else if (options.body !== undefined) {
      headers["content-type"] = "application/json";
      body = Buffer.from(JSON.stringify(options.body));
    }
    if (body !== undefined) headers["content-length"] = String(body.length);
    const response = await exchange(
      url,
      method,
      { ...headers, ...options.headers },
      body,
      this.clientAddress
    );
    this.storeCookies(response.headers);
    const type = response.headers.get("content-type") ?? "";
    const text = (): string => response.body.toString("utf8");
    const parsed: unknown = type.includes("application/json")
      ? JSON.parse(text())
      : type.startsWith("text/")
        ? text()
        : response.body;
    return {
      status: response.status,
      body: parsed as T,
      headers: response.headers,
      error: response.status >= 400 && isErrorBody(parsed) ? parsed.error : null,
    };
  }

  /** Call a named route. Throws unless the status is the expected one. */
  async call<T = unknown>(
    method: string,
    route: ApiRouteName,
    params: Record<string, string> = {},
    options: RequestOptions & { expect?: number } = {}
  ): Promise<T> {
    const response = await this.request<T>(method, apiPath(route, params), options);
    const expected = options.expect ?? (method === "POST" ? [200, 201, 204] : [200, 204]);
    const ok = Array.isArray(expected) ? expected.includes(response.status) : response.status === expected;
    if (!ok) {
      throw new Error(
        `${method} ${API_ROUTES[route]} answered ${response.status} ${response.error?.code ?? ""}: ${response.error?.message ?? ""}`
      );
    }
    return response.body;
  }

  get<T = unknown>(
    route: ApiRouteName,
    params: Record<string, string> = {},
    query: Record<string, string | number> = {}
  ) {
    return this.call<T>("GET", route, params, { query });
  }

  post<T = unknown>(route: ApiRouteName, params: Record<string, string>, body: unknown) {
    return this.call<T>("POST", route, params, { body });
  }

  /** Sign-In with Ethereum, as the login page does. */
  async login(): Promise<SessionDto> {
    const chainId = this.app.ctx.manifest.chainId;
    const challenge = await this.call<ChallengeDto>(
      "POST",
      "authChallenges",
      {},
      { body: { address: this.address, chainId } }
    );
    const signature = await this.wallet.signMessage(challenge.message);
    this.session = await this.call<SessionDto>(
      "POST",
      "authVerify",
      {},
      {
        body: { challengeId: challenge.challengeId, message: challenge.message, signature },
      }
    );
    return this.session;
  }

  async logout(): Promise<void> {
    await this.request("POST", apiPath("authLogout"));
    this.session = null;
  }

  /** Send a contract transaction, wait for it, and let the indexer catch up. */
  async send(tx: Promise<ContractTransactionResponse>): Promise<ContractTransactionReceipt> {
    const receipt = await (await tx).wait();
    if (receipt === null) throw new Error("The transaction has no receipt");
    await this.app.sync();
    return receipt;
  }
}

export function fileForm(
  parts: Record<string, { bytes: Uint8Array; name: string; type?: string } | string>
): FormData {
  const form = new FormData();
  for (const [field, part] of Object.entries(parts)) {
    if (typeof part === "string") form.set(field, part);
    else
      form.set(field, new Blob([part.bytes], { type: part.type ?? "application/octet-stream" }), part.name);
  }
  return form;
}

/**
 * A delivery upload form from a single final file and an optional preview source:
 * `final` becomes `file0`, `preview` becomes the seller's example image `example0`
 * (preview mode CUSTOM), and without one the file has no preview (mode NONE).
 * Any other part passes through unchanged.
 */
export function deliveryForm(
  parts: Record<string, { bytes: Uint8Array; name: string; type?: string } | string>
): FormData {
  const { final, preview, ...rest } = parts;
  const mapped: Parameters<typeof fileForm>[0] = { ...rest };
  if (final !== undefined) mapped["file0"] = final;
  if (preview !== undefined) mapped["example0"] = preview;
  if (final !== undefined && !("previewModes" in rest))
    mapped["previewModes"] = JSON.stringify([preview === undefined ? "NONE" : "CUSTOM"]);
  return fileForm(mapped);
}
