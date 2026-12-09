/** Deterministic pseudo-random numbers (mulberry32) so a failing seed can be replayed. */
export interface Prng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [0, max). */
  int(max: number): number;
  /** Bigint in [0, max) from 52 random bits; close to uniform for max up to 2^52. */
  bigint(max: bigint): bigint;
  /** True with probability p. */
  chance(p: number): boolean;
  pick<T>(items: readonly T[]): T;
}

export function createPrng(seed: number): Prng {
  let state = seed >>> 0;
  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function int(max: number): number {
    return Math.floor(next() * max);
  }
  return {
    next,
    int,
    bigint(max: bigint): bigint {
      const high = BigInt(int(2 ** 26));
      const low = BigInt(int(2 ** 26));
      return ((high << 26n) | low) % max;
    },
    chance(p: number): boolean {
      return next() < p;
    },
    pick<T>(items: readonly T[]): T {
      const item = items[int(items.length)];
      if (item === undefined) throw new Error("pick from an empty list");
      return item;
    },
  };
}
