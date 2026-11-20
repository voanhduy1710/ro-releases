/**
 * Seeded random source. Every random outcome in the game rules comes from one of these, so a fight can be replayed
 * exactly from its seed (needed by tests and by the background / offline calculation).
 */
export type Rng = {
  /** Uniform number, 0 <= x < 1. */
  next(): number
  /** Uniform integer, min <= n <= max. */
  int(min: number, max: number): number
  /** True with probability perTenThousand / 10000 (rAthena's drop-rate scale). */
  chance(perTenThousand: number): boolean
  /** Current internal state; createRng(state()) continues the same sequence. */
  state(): number
}

// mulberry32: small, fast, and good enough for game rolls; state is a single uint32, so it is cheap to save.
export function createRng(seed: number): Rng {
  let s = seed >>> 0
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (perTenThousand) => next() * 10000 < perTenThousand,
    state: () => s
  }
}

/**
 * Mixes two numbers into one 32-bit seed (the finishing steps of MurmurHash3). For building a scratch `Rng` from,
 * say, the game's random state and a party number, without advancing the game's own random source.
 */
export function mixSeed(a: number, b: number): number {
  let h = (a >>> 0) ^ Math.imul((b >>> 0) + 0x9e3779b9, 0x85ebca6b)
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}
