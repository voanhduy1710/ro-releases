import type { PartyRates, StretchLife } from '../state/types.ts'
import { HOUR_MS } from './chunk.ts'

/**
 * Item 307 (review finding 2): the sums over the life of a party measured in stretches (`RateStretch.life`), and the
 * rates of a whole one. Apart from background/apply.ts because they are plain arithmetic.
 */

export function emptyLife(): StretchLife {
  return { onMapMs: 0, fightMs: 0, exp: {}, homunculusExp: {}, kills: {}, used: {}, zeny: 0, deaths: 0 }
}

/** `sums` with `perHour` × `hours` added to each. */
function plus(sums: Record<string, number>, perHour: Record<string, number>, hours: number): Record<string, number> {
  const to = { ...sums }
  for (const [key, rate] of Object.entries(perHour)) to[key] = (to[key] ?? 0) + rate * hours
  return to
}

/** `life` with `ms` of time paid at `rates` added. */
export function withTimePaid(life: StretchLife, rates: PartyRates, ms: number): StretchLife {
  const hours = ms / HOUR_MS
  const exp = { ...life.exp }
  for (const [id, rate] of Object.entries(rates.expPerHour)) {
    const held = exp[id] ?? { base: 0, job: 0 }
    exp[id] = { base: held.base + rate.base * hours, job: held.job + rate.job * hours }
  }
  const used = { ...life.used }
  for (const [id, items] of Object.entries(rates.usedPerHour)) used[id] = plus(used[id] ?? {}, items, hours)
  return {
    onMapMs: life.onMapMs + ms,
    fightMs: life.fightMs + ms * rates.fightShare,
    exp,
    homunculusExp: plus(life.homunculusExp, rates.homunculusExpPerHour ?? {}, hours),
    kills: plus(life.kills, rates.killsPerHour, hours),
    used,
    zeny: life.zeny + rates.zenyPerHour * hours,
    deaths: life.deaths + rates.deathsPerHour * hours
  }
}

/**
 * The rates of a whole life that ended at `atMs`, in a wipe or in a trip to town for a restock item: the mean of
 * everything over it, as a sample of one whole cycle gives them. `last`: the rates of its last stretch, for the
 * records of the companions that were out.
 */
export function ratesOfLife(life: StretchLife, last: PartyRates, wiped: boolean, atMs: number): PartyRates {
  const sampleMs = Math.max(1, Math.round(life.onMapMs))
  const mean = (sums: Record<string, number>): Record<string, number> =>
    Object.fromEntries(Object.entries(sums).map(([key, sum]) => [key, (sum * HOUR_MS) / sampleMs]))
  const { stretch: _over, ...kept } = last
  return {
    ...kept,
    measuredAtMs: atMs,
    sampleMs,
    killsPerHour: mean(life.kills),
    expPerHour: Object.fromEntries(Object.entries(life.exp).map(([id, sum]) => [id, { base: (sum.base * HOUR_MS) / sampleMs, job: (sum.job * HOUR_MS) / sampleMs }])),
    ...(last.homunculusExpPerHour === undefined ? {} : { homunculusExpPerHour: mean(life.homunculusExp) }),
    usedPerHour: Object.fromEntries(Object.entries(life.used).map(([id, sums]) => [id, mean(sums)])),
    zenyPerHour: Math.min(0, (life.zeny * HOUR_MS) / sampleMs) + 0,
    deathsPerHour: (life.deaths * HOUR_MS) / sampleMs,
    fightShare: Math.min(1, life.fightMs / sampleMs),
    wipes: wiped ? 1 : 0,
    runOuts: wiped ? 0 : 1,
    runOutWipes: 0,
    fightMs: Math.min(sampleMs, Math.round(life.fightMs)),
    tripsPerHour: wiped ? 0 : HOUR_MS / sampleMs,
    standsAfterMs: null,
    bagMs: [],
    cutBagMs: []
  }
}
