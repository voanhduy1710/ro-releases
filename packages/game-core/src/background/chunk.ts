import type { GameData } from '../data/game-data.ts'
import type { Character, CharacterId, ExpPair, GameState, Party, PartyBackground, PartyRates, RateCarry, RateChunk } from '../state/types.ts'
import { HOMUNCULUS_MAX_LEVEL } from '../companions/homunculus.ts'
import { tuning } from '../tuning.ts'
import { MAX_BAGS } from './shape.ts'

/**
 * The arithmetic of a chunk (stage 4 Task 6, builder's call): a stretch of time over which a background party is
 * paid by its measured rates. Every amount owed by game time `t` is worked out from the chunk's start, never added
 * up step by step: `owed = carry + rate × (t − start) ÷ 1 h`, of which the whole part `trunc(owed)` has been paid.
 * So paying a chunk in one go or in a thousand small calls gives the very same numbers.
 */

export const HOUR_MS = 3_600_000

/** What is owed of one amount by `atMs`, fractions included. */
export function owedAt(carry: number, perHour: number, startMs: number, atMs: number): number {
  return carry + (perHour * (atMs - startMs)) / HOUR_MS
}

/** The whole part of what is owed by `atMs`: what has been paid of it by then (toward zero, so a loss is paid as a loss). */
export function paidAt(carry: number, perHour: number, startMs: number, atMs: number): number {
  return Math.trunc(owedAt(carry, perHour, startMs, atMs)) + 0
}

/** The fraction left over at `atMs`, to be carried into the next chunk. */
export function leftAt(carry: number, perHour: number, startMs: number, atMs: number): number {
  const owed = owedAt(carry, perHour, startMs, atMs)
  return owed - Math.trunc(owed) + 0
}

/**
 * The earliest game time, not before `startMs`, by which at least `need` (a whole amount, 1 or more) has been paid
 * at `perHour`; Infinity when it never is.
 */
export function timeToReach(need: number, carry: number, perHour: number, startMs: number): number {
  if (!(perHour > 0) || !Number.isFinite(need)) return Infinity
  if (paidAt(carry, perHour, startMs, startMs) >= need) return startMs
  let t = startMs + Math.ceil(((need - carry) * HOUR_MS) / perHour)
  if (!Number.isSafeInteger(t)) return Infinity
  // Rounding of the division can be one off either way: settle on the exact first millisecond.
  for (let n = 0; n < 8 && t - 1 > startMs && paidAt(carry, perHour, startMs, t - 1) >= need; n++) t--
  for (let n = 0; n < 8 && paidAt(carry, perHour, startMs, t) < need; n++) t++
  return paidAt(carry, perHour, startMs, t) >= need ? t : Infinity
}

/** Exp still needed for the next level of one track, or Infinity at the job's highest level. */
function expToNext(character: Character, kind: 'base' | 'job', data: GameData): number {
  const job = data.job(character.job)
  const table = data.expTable(character.job, kind)
  if (job === undefined || table === undefined) return Infinity
  const level = kind === 'base' ? character.baseLevel : character.jobLevel
  const max = kind === 'base' ? job.maxBaseLevel : job.maxJobLevel
  const next = table.exp[level - 1]
  if (level >= max || next === undefined || next <= 0) return Infinity
  return Math.max(1, next - (kind === 'base' ? character.baseExp : character.jobExp))
}

/**
 * Final review F3: exp the character's homunculus still needs to level (`gainHomunculusExp`: it levels while its exp
 * is MORE than the next level's), or Infinity with none, one that is down, or one at its highest level.
 */
function homunculusExpToNext(character: Character, data: GameData): number {
  const h = character.homunculus ?? null
  if (h === null || !h.alive || h.level >= HOMUNCULUS_MAX_LEVEL) return Infinity
  const next = data.homunculus.expTable.exp[h.level - 1]
  if (next === undefined || next <= 0) return Infinity
  return Math.max(1, next + 1 - h.exp)
}

const NO_EXP: ExpPair = { base: 0, job: 0 }

/** The bag scale of a background record: its drawn `bagScale`, else 1. */
export function bagScaleOf(bg: PartyBackground): number {
  const scale = bg.bagScale
  return scale === null || scale === undefined ? 1 : scale
}

/**
 * The scale of a new bag (review fix of integration-s5, drift of the level 30 pay_dun00 scenario): one of the
 * sample's whole bags (`bagMs`) picked with `u` (uniform in [0, 1)), over their mean; null with fewer than two.
 *
 * Bags of a watched party differ a lot in length (from 3 to 11 minutes in that scenario), and the wipe streak only
 * goes back to 0 after `wipeStreakResetMs` of fighting with no wipe. Bags of one length each (the mean) made a
 * party that fights 3.3 minutes a bag need four bags with no wipe to reset its streak where a watched one often needs
 * two or three, so it was held earlier and far more often. Weighted by time, the items are still used at
 * `usedPerHour` on average: a bag of scale s lasts s times the mean and uses its items at `usedPerHour ÷ s`.
 *
 * Review L7: bags of the sample cut short (`cutBagMs`: a plain wipe, or the sample's end) are not whole bags, but
 * leaving them out under-counts long bags, which are the most likely to be cut short (on pay_dun01 at level 30 as
 * many bags are cut by a plain wipe as run out). Counting them as whole bags would be worse: their lengths are too
 * short, and the background cuts its bags by its own drawn wipes once more. So the bags' lengths are taken as the
 * product-limit (Kaplan-Meier) estimate over both kinds: going from the shortest up, each whole bag takes the share
 * still unspent over the bags not yet passed, a cut bag only leaves the count of those. A share left over when the
 * longest bag was cut goes to that bag (it lasted at least that long). The pick and the mean are over those shares,
 * with + − × ÷ only. With no cut bag every bag's share is the same, and the pick is the one above.
 */
export function drawBagScale(rates: PartyRates, u: number): number | null {
  const bags = rates.bagMs ?? []
  if (bags.length < 2) return null
  const cut = rates.cutBagMs ?? []
  if (cut.length === 0) {
    let sum = 0
    for (const ms of bags) sum += ms
    if (!(sum > 0)) return null
    const pick = bags[Math.min(bags.length - 1, Math.floor(u * bags.length))] ?? 0
    return pick > 0 ? Math.min(MAX_BAGS, (pick * bags.length) / sum) : null
  }
  // Shortest first; of the same length, a whole bag before a cut one (the cut one lasted at least as long).
  const all = [...bags.map((ms) => ({ ms, whole: true })), ...cut.map((ms) => ({ ms, whole: false }))]
  all.sort((a, b) => a.ms - b.ms || Number(b.whole) - Number(a.whole))
  const shares: number[] = []
  let left = 1
  let notPassed = all.length
  for (const bag of all) {
    const share = bag.whole ? left / notPassed : 0
    shares.push(share)
    left -= share
    notPassed--
  }
  shares[shares.length - 1] = (shares[shares.length - 1] ?? 0) + left
  let total = 0
  let sum = 0
  for (let at = 0; at < all.length; at++) {
    total += shares[at] ?? 0
    sum += (shares[at] ?? 0) * (all[at]?.ms ?? 0)
  }
  if (!(sum > 0) || !(total > 0)) return null
  let target = u * total
  let pick = 0
  for (let at = 0; at < all.length; at++) {
    const share = shares[at] ?? 0
    if (!(share > 0)) continue
    pick = all[at]?.ms ?? 0
    if (target < share) break
    target -= share
  }
  return pick > 0 ? Math.min(MAX_BAGS, (pick * total) / sum) : null
}

/**
 * How long stale rates measured at `rates.measuredAtMs` are used before they are measured again (`tuning`'s
 * `rateMinReuseMs` and `rateReuseGrowth`): `rateMinReuseMs`, or the time since the party's anchor × the growth when
 * that is longer, read from the state alone. With the owner's growth 1 (2026-11-30) each window is as long as the time
 * from the anchor to the measurement, so the number of measurements over any time away grows with its logarithm.
 */
export function reuseWindowMs(bg: PartyBackground, rates: PartyRates): number {
  const since = bg.anchorMs === null ? 0 : Math.max(0, rates.measuredAtMs - bg.anchorMs)
  return Math.max(tuning.rateMinReuseMs, since * tuning.rateReuseGrowth)
}

/**
 * The latest moment the rates' stretch may end when the clock is at `atMs` (second review of item 307, finding 3): as
 * long as `measureNext` can make one, or one whole life ahead. Only a damaged save has one further on.
 */
export function latestStretchEndMs(bg: PartyBackground, rates: PartyRates, atMs: number): number {
  if (rates.stretch?.whole !== undefined) return atMs + tuning.rateChunkMaxMs + rates.stretch.whole.ms
  const sampleMs = Math.max(1_000, Math.min(rates.sampleMs, 2 * tuning.measureMaxSimMs))
  const sinceMs = Math.max(0, rates.measuredAtMs - (bg.anchorMs ?? rates.measuredAtMs)) + sampleMs
  return rates.measuredAtMs + sampleMs + Math.ceil(Math.max(tuning.stretchLeapMaxMs, sinceMs * tuning.stretchLeapGrowth))
}

/** Expected wipes per ms of the chunk's time (fighting time × the pooled evidence), 0 when there is none. */
function wipesPerMs(bg: PartyBackground, rates: PartyRates): number {
  const evidence = bg.wipeEvidence
  if (!(evidence.wipes > 0) || !(evidence.sampledFightMs > 0) || !(rates.fightShare > 0)) return 0
  return (rates.fightShare * evidence.wipes) / evidence.sampledFightMs
}

/**
 * When a chunk starting at `startMs` ends (rule 3 of the plan), before its wipe is drawn: the first of the next
 * base or job level of any living member, the moment a carried item a living member uses runs out, the moment stale
 * rates may be measured again (`reuseWindowMs`), the moment a member who is down stands up (`standsAfterMs` after
 * the measurement), `rateChunkMaxMs`, and the length over which one wipe is expected (so that the wipe draw of
 * `drawWipe` stays exact). Rates of a stretch (`PartyRates.stretch`) end with it, whether stale or not, and draw no
 * wipe; those of a whole life also end the chunk where that life ends, and are measured again as any others are. Never before `startMs + 1`. The time the caller wants to advance is not one of them: a
 * chunk may outlast a call, and the next call goes on paying it.
 */
export function chunkEnd(state: GameState, data: GameData, party: Party, bg: PartyBackground, rates: PartyRates, startMs: number): number {
  let end = startMs + tuning.rateChunkMaxMs
  let someoneDown = false
  for (const id of party.members) {
    const character = state.characters[id]
    if (character === undefined) continue
    if (character.hp <= 0) {
      someoneDown = true
      continue
    }
    const exp = rates.expPerHour[id]
    if (exp !== undefined) {
      const carry = bg.carry.exp[id] ?? NO_EXP
      end = Math.min(end, timeToReach(expToNext(character, 'base', data), carry.base, exp.base, startMs))
      end = Math.min(end, timeToReach(expToNext(character, 'job', data), carry.job, exp.job, startMs))
    }
    const homExp = rates.homunculusExpPerHour?.[id]
    if (homExp !== undefined) end = Math.min(end, timeToReach(homunculusExpToNext(character, data), bg.carry.homunculusExp?.[id] ?? 0, homExp, startMs))
    const homDeaths = homunculusDeathsPerMs(character, bg)
    if (homDeaths > 0) end = Math.min(end, startMs + Math.max(HOMUNCULUS_MIN_CHUNK_MS, Math.floor(1 / homDeaths)))
    const mercDeaths = mercenaryDeathsPerMs(character, bg)
    if (mercDeaths > 0) end = Math.min(end, startMs + Math.max(HOMUNCULUS_MIN_CHUNK_MS, Math.floor(1 / mercDeaths)))
    const used = rates.usedPerHour[id] ?? {}
    for (const key of Object.keys(used)) {
      const itemId = Number(key)
      const have = character.carried[itemId] ?? 0
      if (have <= 0) continue
      end = Math.min(end, timeToReach(have, bg.carry.used[id]?.[itemId] ?? 0, (used[itemId] ?? 0) / bagScaleOf(bg), startMs))
    }
  }
  const stretch = rates.stretch
  if (stretch !== undefined) end = Math.min(end, stretch.untilMs)
  if (stretch !== undefined && stretch.whole === undefined) return Math.max(end, startMs + 1)
  if (bg.stale) end = Math.min(end, rates.measuredAtMs + reuseWindowMs(bg, rates))
  if (someoneDown && rates.standsAfterMs !== null) end = Math.min(end, rates.measuredAtMs + rates.standsAfterMs)
  const perMs = stretch === undefined ? wipesPerMs(bg, rates) : 0
  if (perMs > 0) end = Math.min(end, startMs + Math.max(1, Math.floor(1 / perMs)))
  return Math.max(end, startMs + 1)
}

/**
 * The wipe of a chunk from `startMs` to `endMs` (review fix of stage 4 Task 6), drawn once when the chunk begins with
 * the party's own random source (`u`, one draw, uniform in [0, 1)) and kept in the chunk, so that it does not depend
 * on how the time is cut into calls. The rule, with only + − × ÷ and floor (no logarithm: the same bits on every
 * device):
 *
 *   x = (endMs − startMs) × fightShare × wipes ÷ sampledFightMs   expected wipes in the chunk (≤ 1, `chunkEnd`)
 *   p = x ÷ (1 + x ÷ 2)                                           the chance that the chunk ends in a wipe
 *   a wipe iff u < p, at startMs + 1 + floor((endMs − startMs − 1) × u ÷ p)  (uniform in the chunk)
 *
 * A chunk that wipes ends at the wipe, so on average it lasts (1 − p ÷ 2) of its length; p is chosen so that wipes
 * per fighting millisecond over many chunks equal the evidence's `wipes ÷ sampledFightMs` exactly (renewal: p ÷
 * (1 − p ÷ 2) = x). Returns the moment, or null for no wipe.
 */
export function drawWipe(bg: PartyBackground, rates: PartyRates, startMs: number, endMs: number, u: number): number | null {
  const span = endMs - startMs
  const x = span * wipesPerMs(bg, rates)
  if (!(x > 0) || span < 2) return null
  const p = x / (1 + x / 2)
  if (!(u < p)) return null
  return Math.min(endMs - 1, startMs + 1 + Math.floor(((span - 1) * u) / p))
}

/**
 * Review of the F3 fix: the shortest chunk a homunculus's chance of dying makes, and the least time out its evidence
 * is read over, so that evidence of a homunculus out for a few ms (or a damaged save) cannot cut the time into
 * ms-long chunks. A homunculus that dies within its first second out is then seen to live about a second.
 */
const HOMUNCULUS_MIN_CHUNK_MS = 1_000
const HOMUNCULUS_MIN_OUT_MS = 1_000

/**
 * Final review F3: expected deaths per ms of the character's homunculus while it is out, from the pooled evidence
 * (`deaths ÷ outMs`, the deaths including the wear of `homunculusWear`, background/measure.ts; `outMs` at least
 * `HOMUNCULUS_MIN_OUT_MS`); 0 with none out or none seen.
 */
function homunculusDeathsPerMs(character: Character, bg: PartyBackground): number {
  const h = character.homunculus ?? null
  const evidence = bg.homunculusEvidence?.[character.id]
  if (character.hp <= 0 || h === null || !h.alive || evidence === undefined || !(evidence.outMs > 0)) return 0
  return evidence.deaths / Math.max(evidence.outMs, HOMUNCULUS_MIN_OUT_MS)
}

/**
 * Owner 2026-12-11: expected deaths per ms of the character's mercenary while it is out (its owner standing), from
 * the pooled evidence, as `homunculusDeathsPerMs`; 0 with none out or none seen.
 */
function mercenaryDeathsPerMs(character: Character, bg: PartyBackground): number {
  const evidence = bg.mercenaryEvidence?.[character.id]
  if (character.hp <= 0 || (character.mercenary ?? null) === null || evidence === undefined || !(evidence.outMs > 0)) return 0
  return evidence.deaths / Math.max(evidence.outMs, HOMUNCULUS_MIN_OUT_MS)
}

/**
 * Owner 2026-12-11: the mercenary death of a chunk from `startMs` to `endMs`, drawn as `drawHomunculusDeath` draws a
 * homunculus death (one draw of `next` for each member in the party's order whose mercenary is out and can die). The
 * first of them, or null when none dies.
 */
export function drawMercenaryDeath(
  state: GameState,
  party: Party,
  bg: PartyBackground,
  startMs: number,
  endMs: number,
  next: () => number
): { ownerId: CharacterId; atMs: number } | null {
  const span = endMs - startMs
  if (span < 2 || bg.mercenaryEvidence === undefined) return null
  let first: { ownerId: CharacterId; atMs: number } | null = null
  for (const id of party.members) {
    const character = state.characters[id]
    if (character === undefined) continue
    const x = span * mercenaryDeathsPerMs(character, bg)
    if (!(x > 0)) continue
    const p = x / (1 + x / 2)
    const u = next()
    if (!(u < p)) continue
    const atMs = Math.min(endMs - 1, startMs + 1 + Math.floor(((span - 1) * u) / p))
    if (first === null || atMs < first.atMs) first = { ownerId: id, atMs }
  }
  return first
}

/**
 * Final review F3: the homunculus death of a chunk from `startMs` to `endMs`, drawn as `drawWipe` draws a wipe (the
 * same rule, one draw of `next` for each member in the party's order whose homunculus is out and can die). The
 * first of them, or null when none dies. The chunk is never longer than one expected death (`chunkEnd`).
 */
export function drawHomunculusDeath(
  state: GameState,
  party: Party,
  bg: PartyBackground,
  startMs: number,
  endMs: number,
  next: () => number
): { ownerId: CharacterId; atMs: number } | null {
  const span = endMs - startMs
  if (span < 2 || bg.homunculusEvidence === undefined) return null
  let first: { ownerId: CharacterId; atMs: number } | null = null
  for (const id of party.members) {
    const character = state.characters[id]
    if (character === undefined) continue
    const x = span * homunculusDeathsPerMs(character, bg)
    if (!(x > 0)) continue
    const p = x / (1 + x / 2)
    const u = next()
    if (!(u < p)) continue
    const atMs = Math.min(endMs - 1, startMs + 1 + Math.floor(((span - 1) * u) / p))
    if (first === null || atMs < first.atMs) first = { ownerId: id, atMs }
  }
  return first
}

/**
 * The carry when the chunk is closed at `atMs`: every fraction owed by then and not paid (items at their rate over
 * the bag's `bagScale`, as they were paid). `zeny` is the whole sum
 * owed (whole part included): zeny is only paid when a chunk ends, by the caller. `stolen` is all that was stolen and is
 * not in the storage yet, for the caller too.
 */
export function carryAt(carry: RateCarry, rates: PartyRates, chunk: RateChunk, atMs: number, bagScale = 1): RateCarry {
  const start = chunk.startMs
  const exp: Record<CharacterId, ExpPair> = { ...carry.exp }
  for (const [id, rate] of Object.entries(rates.expPerHour)) {
    const c = carry.exp[id] ?? NO_EXP
    exp[id] = { base: leftAt(c.base, rate.base, start, atMs), job: leftAt(c.job, rate.job, start, atMs) }
  }
  let homunculusExp = carry.homunculusExp
  if (rates.homunculusExpPerHour !== undefined) {
    homunculusExp = { ...(carry.homunculusExp ?? {}) }
    for (const [id, rate] of Object.entries(rates.homunculusExpPerHour)) homunculusExp[id] = leftAt(homunculusExp[id] ?? 0, rate, start, atMs)
  }
  const kills: Record<number, number> = { ...carry.kills }
  for (const [key, rate] of Object.entries(rates.killsPerHour)) {
    kills[Number(key)] = leftAt(carry.kills[Number(key)] ?? 0, rate, start, atMs)
  }
  const used: Record<CharacterId, Record<number, number>> = { ...carry.used }
  for (const [id, items] of Object.entries(rates.usedPerHour)) {
    const own: Record<number, number> = { ...(carry.used[id] ?? {}) }
    for (const [key, rate] of Object.entries(items)) own[Number(key)] = leftAt(own[Number(key)] ?? 0, rate / bagScale, start, atMs)
    used[id] = own
  }
  let stolen = carry.stolen
  for (const [key, items] of Object.entries(rates.stolenPerHour ?? {})) {
    const mobId = Number(key)
    const own: Record<number, number> = { ...(stolen?.[mobId] ?? {}) }
    for (const [id, rate] of Object.entries(items)) own[Number(id)] = Math.min(tuning.maxUnrolledKills, owedAt(own[Number(id)] ?? 0, rate, start, atMs))
    stolen = { ...stolen, [mobId]: own }
  }
  return {
    exp,
    ...(homunculusExp === undefined ? {} : { homunculusExp }),
    kills,
    used,
    zeny: owedAt(carry.zeny, rates.zenyPerHour + (rates.stolenZenyPerHour ?? 0), start, atMs) + 0,
    deaths: leftAt(carry.deaths, rates.deathsPerHour, start, atMs),
    ...(stolen === undefined ? {} : { stolen })
  }
}
