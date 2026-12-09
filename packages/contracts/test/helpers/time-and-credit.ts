import { networkHelpers } from "./connection.ts";
import type { Fixture } from "./fixture.ts";

/** The next transaction is mined in a block with exactly this timestamp. */
export async function atTimestamp(timestamp: bigint): Promise<void> {
  await networkHelpers.time.setNextBlockTimestamp(timestamp);
}

/** Offsets for the t-1, t, t+1 boundary tests. */
export const BOUNDARY = [
  { label: "t-1", offset: -1n },
  { label: "t", offset: 0n },
  { label: "t+1", offset: 1n },
] as const;

/** Credit of each address now, in the same order. */
export async function creditsOf(fx: Fixture, addresses: string[]): Promise<bigint[]> {
  return Promise.all(addresses.map((address) => fx.marketplace.creditOf(address)));
}

/** Runs `action` and returns how much each address's credit grew. */
export async function creditChanges(
  fx: Fixture,
  addresses: string[],
  action: () => Promise<unknown>,
): Promise<bigint[]> {
  const before = await creditsOf(fx, addresses);
  await action();
  const after = await creditsOf(fx, addresses);
  return after.map((value, index) => value - (before[index] ?? 0n));
}
