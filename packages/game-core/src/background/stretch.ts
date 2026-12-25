import type { PartyRates, RateStretch, SeenLives, StretchLife } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { HOUR_MS } from './chunk.ts'

/**
 * Item 307 (review finding 2): the sums over the life of a party measured in stretches (`RateStretch.life`), and the
 * rates of whole ones. Apart from background/apply.ts because they are plain arithmetic.
 */

export function emptyLife(): StretchLife {
  return { onMapMs: 0, fightMs: 0, exp: {}, homunculusExp: {}, kills: {}, used: {}, zeny: 0, deaths: 0 }
}

/** The most lives noted; also the most that end the noting (`lifeEnded`). */
export const MAX_LIVES = 50

/** `a` + `b` within the bounds of the save's shape check, also from a damaged life. */
const add = (a: number, b: number): number => Math.max(-Number.MAX_SAFE_INTEGER, Math.min(Number.MAX_SAFE_INTEGER, a + b))

/** `sums` with `perHour` × `hours` added to each. */
function plus(sums: Record<string, number>, perHour: Record<string, number>, hours: number): Record<string, number> {
  const to = { ...sums }
  for (const [key, rate] of Object.entries(perHour)) to[key] = add(to[key] ?? 0, rate * hours)
  return to
}

type Stolen = NonNullable<PartyRates['stolenPerHour']>
/** `a` with `b` × `times` added, monster by monster and item by item; undefined when both are. */
function plusStolen(a: Stolen | undefined, b: Stolen | undefined, times: number): Stolen | undefined {
  if (b === undefined) return a
  const to: Stolen = { ...a }
  for (const [mobId, items] of Object.entries(b)) to[Number(mobId)] = plus(to[Number(mobId)] ?? {}, items, times)
  return to
}

/** The fields of `StretchLife` for what was stolen, left out when nothing was. */
function stolenPart(stolen: Stolen | undefined, zeny: number): Pick<StretchLife, 'stolen' | 'stolenZeny'> {
  return { ...(stolen === undefined ? {} : { stolen }), ...(zeny > 0 ? { stolenZeny: zeny } : {}) }
}

/** `life` with `ms` of time paid at `rates` added. */
export function withTimePaid(life: StretchLife, rates: PartyRates, ms: number): StretchLife {
  const hours = ms / HOUR_MS
  const exp = { ...life.exp }
  for (const [id, rate] of Object.entries(rates.expPerHour)) {
    const held = exp[id] ?? { base: 0, job: 0 }
    exp[id] = { base: add(held.base, rate.base * hours), job: add(held.job, rate.job * hours) }
  }
  const used = { ...life.used }
  for (const [id, items] of Object.entries(rates.usedPerHour)) used[id] = plus(used[id] ?? {}, items, hours)
  return {
    onMapMs: add(life.onMapMs, ms),
    fightMs: add(life.fightMs, ms * rates.fightShare),
    exp,
    homunculusExp: plus(life.homunculusExp, rates.homunculusExpPerHour ?? {}, hours),
    kills: plus(life.kills, rates.killsPerHour, hours),
    used,
    zeny: add(life.zeny, rates.zenyPerHour * hours),
    deaths: add(life.deaths, rates.deathsPerHour * hours),
    ...stolenPart(plusStolen(life.stolen, rates.stolenPerHour, hours), add(life.stolenZeny ?? 0, (rates.stolenZenyPerHour ?? 0) * hours))
  }
}

/**
 * `seen` with one more life, `life`, that ended just now, in a wipe or in a trip to town for a restock item. `lost`: what
 * each member's HP and SP are below full at its end.
 */
export function withLifeEnded(seen: SeenLives | undefined, life: StretchLife, wiped: boolean, lost: SeenLives['lost']): SeenLives {
  const lives = [...(seen?.lives ?? []), { ms: Math.max(1, Math.round(life.onMapMs)), wiped }].slice(-MAX_LIVES)
  if (seen === undefined) return { lives, sum: life, lost }
  const { sum } = seen
  const pairsOf = <T extends Record<string, number>>(a: Record<string, T>, b: Record<string, T>): Record<string, T> => {
    const to = { ...a }
    for (const [id, own] of Object.entries(b)) to[id] = plus(to[id] ?? {}, own, 1) as T
    return to
  }
  return {
    lives,
    sum: {
      onMapMs: add(sum.onMapMs, life.onMapMs),
      fightMs: add(sum.fightMs, life.fightMs),
      exp: pairsOf(sum.exp, life.exp),
      homunculusExp: plus(sum.homunculusExp, life.homunculusExp, 1),
      kills: plus(sum.kills, life.kills, 1),
      used: pairsOf(sum.used, life.used),
      zeny: add(sum.zeny, life.zeny),
      deaths: add(sum.deaths, life.deaths),
      ...stolenPart(plusStolen(sum.stolen, life.stolen, 1), add(sum.stolenZeny ?? 0, life.stolenZeny ?? 0))
    },
    lost: pairsOf(seen.lost, lost)
  }
}

/**
 * The rates of the whole lives `seen`, the last of which ended at `atMs`: the mean of everything over them, as a sample
 * of whole cycles gives them. `last`: the rates of the last stretch, for the records of the companions that were out.
 * Every rate stays within the bounds of the save's shape check (background/shape.ts), also from a damaged life.
 */
export function ratesOfLives(seen: SeenLives, last: PartyRates, atMs: number): PartyRates {
  const { lives, sum } = seen
  const sampleMs = Math.max(1, Math.round(sum.onMapMs))
  const perHour = (amount: number, most: number): number => Math.max(-most, Math.min(most, (amount * HOUR_MS) / sampleMs)) + 0
  const mean = (sums: Record<string, number>, most: number): Record<string, number> =>
    Object.fromEntries(Object.entries(sums).map(([key, amount]) => [key, perHour(amount, most)]))
  const { maxCountPerHour: count, maxExpPerHour: exp } = tuning
  const wipes = lives.filter((life) => life.wiped).length
  const { stolenPerHour: _items, stolenZenyPerHour: _zeny, ...lastPlain } = last
  return {
    ...lastPlain,
    measuredAtMs: atMs,
    sampleMs,
    killsPerHour: mean(sum.kills, count),
    expPerHour: Object.fromEntries(Object.entries(sum.exp).map(([id, own]) => [id, { base: perHour(own.base, exp), job: perHour(own.job, exp) }])),
    ...(last.homunculusExpPerHour === undefined ? {} : { homunculusExpPerHour: mean(sum.homunculusExp, exp) }),
    usedPerHour: Object.fromEntries(Object.entries(sum.used).map(([id, sums]) => [id, mean(sums, count)])),
    zenyPerHour: Math.min(0, perHour(sum.zeny, exp)),
    ...(sum.stolen === undefined ? {} : { stolenPerHour: Object.fromEntries(Object.entries(sum.stolen).map(([mobId, items]) => [mobId, mean(items, count)])) }),
    ...((sum.stolenZeny ?? 0) > 0 ? { stolenZenyPerHour: perHour(sum.stolenZeny ?? 0, exp) } : {}),
    deathsPerHour: perHour(sum.deaths, count),
    fightShare: Math.min(1, sum.fightMs / sampleMs),
    wipes,
    runOuts: lives.length - wipes,
    runOutWipes: 0,
    fightMs: Math.min(sampleMs, Math.round(sum.fightMs)),
    tripsPerHour: perHour(lives.length - wipes, count),
    standsAfterMs: null,
    bagMs: [],
    cutBagMs: [],
    // The first of its lives begins when it goes back to its map (`nextLife`).
    stretch: {
      untilMs: atMs,
      poolsPerHour: {},
      downs: [],
      wipe: false,
      statuses: {},
      whole: { ms: 1, lives, lost: Object.fromEntries(Object.entries(seen.lost).map(([id, lost]) => [id, { hp: lost.hp / lives.length, sp: lost.sp / lives.length }])) }
    }
  }
}

/** The stretch of a party's next life from `startMs` on, as long as one of the lives seen, picked with `u` (uniform in [0, 1)). */
export function nextLife(stretch: RateStretch, startMs: number, u: number): RateStretch {
  const { whole } = stretch
  const life = whole?.lives[Math.floor(u * whole.lives.length)]
  if (whole === undefined || life === undefined) return stretch
  const poolsPerHour = Object.fromEntries(
    Object.entries(whole.lost).map(([id, lost]) => [id, { hp: (-lost.hp * HOUR_MS) / life.ms + 0, sp: (-lost.sp * HOUR_MS) / life.ms + 0 }])
  )
  return { ...stretch, untilMs: startMs + life.ms, wipe: life.wiped, poolsPerHour, whole: { ...whole, ms: life.ms } }
}
