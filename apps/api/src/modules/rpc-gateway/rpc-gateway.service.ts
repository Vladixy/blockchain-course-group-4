import type { AppContext } from "../../context.ts";

// no node-side signing or chain control methods
export const ALLOWED_RPC_METHODS: ReadonlySet<string> = new Set([
  "eth_chainId",
  "net_version",
  "eth_blockNumber",
  "eth_getBlockByNumber",
  "eth_getBlockByHash",
  "eth_getBalance",
  "eth_getCode",
  "eth_getTransactionCount",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
  "eth_getLogs",
  "eth_call",
  "eth_estimateGas",
  "eth_gasPrice",
  "eth_maxPriorityFeePerGas",
  "eth_feeHistory",
  "eth_sendRawTransaction",
]);

export const MAX_BATCH = 20;
const METHOD_NOT_ALLOWED = -32601;
const INVALID_REQUEST = -32600;
const UPSTREAM_ERROR = -32603;

interface RpcRequest {
  jsonrpc: "2.0";
  id: string | number | null;
  method: string;
  params?: unknown;
}

type RpcResponse = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rpcError(id: unknown, code: number, message: string): RpcResponse {
  const safeId = typeof id === "string" || typeof id === "number" ? id : null;
  return { jsonrpc: "2.0", id: safeId, error: { code, message } };
}

function parseEntry(entry: unknown): RpcRequest | RpcResponse {
  if (!isRecord(entry) || entry["jsonrpc"] !== "2.0" || typeof entry["method"] !== "string") {
    return rpcError(
      isRecord(entry) ? entry["id"] : null,
      INVALID_REQUEST,
      "Invalid JSON-RPC request",
    );
  }
  const id = entry["id"];
  if (!ALLOWED_RPC_METHODS.has(entry["method"])) {
    return rpcError(
      id,
      METHOD_NOT_ALLOWED,
      `Method ${entry["method"].slice(0, 64)} is not allowed through this gateway`,
    );
  }
  const safeId = typeof id === "string" || typeof id === "number" ? id : null;
  return { jsonrpc: "2.0", id: safeId, method: entry["method"], params: entry["params"] ?? [] };
}

function isRequest(value: RpcRequest | RpcResponse): value is RpcRequest {
  return "method" in value;
}

async function forward(ctx: AppContext, request: RpcRequest): Promise<RpcResponse> {
  try {
    const response = await fetch(ctx.config.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(15_000),
    });
    const body: unknown = await response.json();
    return isRecord(body)
      ? body
      : rpcError(request.id, UPSTREAM_ERROR, "Invalid response from the node");
  } catch {
    return rpcError(request.id, UPSTREAM_ERROR, "The blockchain node cannot be reached");
  }
}

// answers in the original order
export async function relay(ctx: AppContext, body: unknown): Promise<RpcResponse | RpcResponse[]> {
  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > MAX_BATCH) {
      return rpcError(null, INVALID_REQUEST, `A batch must hold 1 to ${MAX_BATCH} requests`);
    }
    return Promise.all(
      body.map((entry: unknown) => {
        const parsed = parseEntry(entry);
        return isRequest(parsed) ? forward(ctx, parsed) : Promise.resolve(parsed);
      }),
    );
  }
  const parsed = parseEntry(body);
  return isRequest(parsed) ? forward(ctx, parsed) : parsed;
}
