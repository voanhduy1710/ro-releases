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
