import { parseEther, Wallet } from "ethers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiPath, RPC_GATEWAY_PATH } from "@group4/shared";
import type { ChallengeDto, ConfigDto } from "@group4/shared";
import { MAX_BATCH } from "../../../src/modules/rpc-gateway/rpc-gateway.service.ts";
import { expectError } from "../../helpers/assertions.ts";
import { TestUser } from "../../helpers/client.ts";
import { startTestApp } from "../../helpers/environment.ts";
import type { TestApp } from "../../helpers/environment.ts";

const DEPLOYED_ORIGIN = "https://demo.example.test";

interface RpcReply {
  jsonrpc: "2.0";
  id: number | string | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const entry = (id: number, method: string, params: unknown[] = []) => ({
  jsonrpc: "2.0",
  id,
  method,
  params,
});

describe("the RPC gateway in local mode", () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await startTestApp();
  });
  afterAll(async () => {
    await app.stop();
  });

  it("does not exist: the browser talks to the loopback node directly", async () => {
    const visitor = TestUser.demo(app, "buyer1");
    expectError(
      await visitor.request("POST", RPC_GATEWAY_PATH, { body: entry(1, "eth_chainId") }),
      404,
    );
    expectError(await visitor.request("GET", RPC_GATEWAY_PATH), 404);
    const config = await visitor.get<ConfigDto>("config");
    expect(config.mode).toBe("local");
    expect(config.rpcUrl).toBe(app.config.rpcUrl);
  });
});

describe("the RPC gateway in deployed mode", () => {
  let app: TestApp;
  let visitor: TestUser;

  beforeAll(async () => {
    app = await startTestApp({
      APP_DEPLOYED: "true",
      PUBLIC_ORIGIN: DEPLOYED_ORIGIN,
      CHAIN_ID: "31337",
    });
    visitor = TestUser.demo(app, "buyer1");
  });
  afterAll(async () => {
    await app.stop();
  });

  /** A wallet's request: no Origin, no cookies, no CSRF header. */
  const rpc = (body: unknown) =>
    visitor.request<RpcReply | RpcReply[]>("POST", RPC_GATEWAY_PATH, {
      body,
      origin: null,
      omit: ["deployment", "csrf"],
    });

  it("advertises the gateway as the RPC URL and marks cookies Secure", async () => {
    const config = await visitor.get<ConfigDto>("config");
    expect(config.mode).toBe("deployed");
    expect(config.useDevWallet).toBe(false);
    expect(config.rpcUrl).toBe(`${DEPLOYED_ORIGIN}${RPC_GATEWAY_PATH}`);
    expect(JSON.stringify(config)).not.toContain(app.config.rpcUrl);

    const challenge = await visitor.request<ChallengeDto>("POST", apiPath("authChallenges"), {
      body: { address: visitor.address, chainId: app.ctx.manifest.chainId },
    });
    expect(challenge.status).toBe(201);
    const verify = await visitor.request("POST", apiPath("authVerify"), {
      body: {
        challengeId: challenge.body.challengeId,
        message: challenge.body.message,
        signature: await visitor.wallet.signMessage(challenge.body.message),
      },
    });
    expect(verify.status).toBe(200);
    const cookies = [...challenge.headers.getSetCookie(), ...verify.headers.getSetCookie()];
    expect(cookies.length).toBeGreaterThan(0);
    for (const line of cookies) {
      expect(line).toMatch(/;\s*Secure/i);
      expect(line).toMatch(/;\s*HttpOnly/i);
    }
    // The page may connect to its own origin only, not to the loopback node.
    expect(challenge.headers.get("content-security-policy")).toMatch(/connect-src 'self' blob:/);
  });

  it("forwards allowed read methods to the node", async () => {
    const chainId = await rpc(entry(1, "eth_chainId"));
    expect(chainId.status).toBe(200);
    expect(chainId.headers.get("cache-control")).toBe("no-store");
    expect(chainId.body).toMatchObject({ jsonrpc: "2.0", id: 1, result: "0x7a69" });
    const block = (await rpc(entry(2, "eth_blockNumber"))).body as RpcReply;
    expect(Number(block.result)).toBeGreaterThan(0);
    const code = (await rpc(entry(3, "eth_getCode", [app.ctx.manifest.contractAddress, "latest"])))
      .body as RpcReply;
    expect(String(code.result).length).toBeGreaterThan(10);
  });

  it("refuses node control, signing, and unknown methods without forwarding them", async () => {
    const target = Wallet.createRandom().address;
    for (const [method, params] of [
      ["hardhat_setBalance", [target, "0xde0b6b3a7640000"]],
      ["evm_increaseTime", [3600]],
      ["evm_mine", []],
      ["eth_accounts", []],
      ["eth_sendTransaction", [{ from: target, to: target, value: "0x1" }]],
      ["eth_sign", [target, "0x00"]],
      ["personal_sign", ["0x00", target]],
      ["debug_traceTransaction", ["0x00"]],
      ["no_such_method", []],
    ] as const) {
      const reply = await rpc(entry(7, method, [...params]));
      expect(reply.status).toBe(200);
      expect(reply.body).toMatchObject({ jsonrpc: "2.0", id: 7, error: { code: -32601 } });
    }
    expect(await app.ctx.chain.provider.getBalance(target)).toBe(0n);
    for (const bad of [
      { id: 1, method: "eth_chainId" },
      { jsonrpc: "2.0", id: 2 },
      { jsonrpc: "2.0", id: 3, method: 42 },
    ]) {
      expect((await rpc(bad)).body).toMatchObject({ error: { code: -32600 } });
    }
    // A body that is not a JSON object or array is refused before it reaches the relay.
    for (const bad of ["eth_chainId", null]) expect((await rpc(bad)).status).toBe(400);
  });

  it("answers a mixed batch in order, refusing only the disallowed entries", async () => {
    const reply = await rpc([
      entry(1, "eth_chainId"),
      entry(2, "hardhat_mine", ["0x10"]),
      { id: 3 },
      entry(4, "net_version"),
    ]);
    const items = reply.body as RpcReply[];
    expect(items.map((item) => item.id)).toEqual([1, 2, 3, 4]);
    expect(items[0]?.result).toBe("0x7a69");
    expect(items[1]?.error?.code).toBe(-32601);
    expect(items[2]?.error?.code).toBe(-32600);
    expect(items[3]?.result).toBe("31337");
  });

  it("rejects an empty batch and a batch above the limit as a whole", async () => {
    expect((await rpc([])).body).toMatchObject({ id: null, error: { code: -32600 } });
    const tooMany = Array.from({ length: MAX_BATCH + 1 }, (_, i) => entry(i, "eth_chainId"));
    expect((await rpc(tooMany)).body).toMatchObject({ id: null, error: { code: -32600 } });
    const full = (await rpc(tooMany.slice(0, MAX_BATCH))).body as RpcReply[];
    expect(full).toHaveLength(MAX_BATCH);
    expect(full.every((item) => item.result === "0x7a69")).toBe(true);
  });

  it("relays an already-signed transaction", async () => {
    const sender = await TestUser.fresh(app, parseEther("1"));
    const recipient = Wallet.createRandom().address;
    const provider = app.ctx.chain.provider;
    const signed = await sender.wallet.signTransaction(
      await sender.wallet.populateTransaction({ to: recipient, value: parseEther("0.25") }),
    );
    const reply = (await rpc(entry(9, "eth_sendRawTransaction", [signed]))).body as RpcReply;
    expect(reply.error).toBeUndefined();
    const receipt = await provider.waitForTransaction(String(reply.result), 1, 10_000);
    expect(receipt?.status).toBe(1);
    expect(await provider.getBalance(recipient)).toBe(parseEther("0.25"));
  });
});
