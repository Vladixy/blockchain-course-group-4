import { createHash } from "node:crypto";
import { expect } from "vitest";
import type { BalanceDto, ErrorCode } from "@group4/shared";
import type { ApiResponse, TestUser } from "./client.ts";

/** Assert an API refusal by status and, when given, its stable error code. */
export function expectError(
  response: ApiResponse<unknown>,
  status: number,
  code?: ErrorCode,
): void {
  const detail = `${response.status} ${response.error?.code ?? ""} ${response.error?.message ?? ""}`;
  expect(response.status, detail).toBe(status);
  if (code !== undefined) expect(response.error?.code, detail).toBe(code);
}

export function sha256Hex(bytes: Uint8Array): string {
  return `0x${createHash("sha256").update(bytes).digest("hex")}`;
}

/**
 * The balance projection agrees with the contract: the live credit equals creditOf, and the
 * indexed totals (credited minus withdrawn) add up to the same amount.
 */
export async function expectBalanceMatchesChain(user: TestUser): Promise<BalanceDto> {
  await user.app.sync();
  const balance = await user.get<BalanceDto>("myBalance");
  const onChain = await user.contract.creditOf(user.address);
  expect(balance.creditWei).toBe(onChain.toString());
  expect(BigInt(balance.creditedTotalWei) - BigInt(balance.withdrawnTotalWei)).toBe(onChain);
  return balance;
}

/** A response body contains none of the given strings anywhere. */
export function expectNoneOf(body: unknown, secrets: string[]): void {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  for (const secret of secrets) expect(text, `response leaks "${secret}"`).not.toContain(secret);
}
