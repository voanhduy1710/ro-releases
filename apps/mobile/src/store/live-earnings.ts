import type { GameEvent, PartyId } from '@ro-idle/game-core'

/**
 * Phase 2 fix 1: what the watched party earns, measured app-side from its live events. The engine forgets a party's
 * background rates while it is watched, so the Fight earnings line counts the feed instead: the exp of the party's
 * members and the monsters that die in its fights, over the last ten minutes of game time. Pure; the game store
 * keeps one window for the watched party and feeds it the events of each step (the same events as the feed).
 */

/** The window: the last ten minutes of game time. */
export const LIVE_WINDOW_MS = 600_000
/** Nothing is said before a minute is covered: a few kills are not a rate. */
export const LIVE_MIN_MS = 60_000
/** Samples are added up per second of game time, so a window holds at most 600 of them. */
const BUCKET_MS = 1_000

/** What one second of game time brought: kills, and each member's base and job exp. */
export interface LiveBucket {
  atMs: number
  kills: number
  exp: Readonly<Record<string, { base: number; job: number }>>
}

/** Sums over the buckets a window holds, kept as buckets are added and pruned, so reading rates is O(1). */
export interface LiveTotals {
  base: number
  job: number
  kills: number
  /** Each member's base exp. */
  baseBy: Readonly<Record<string, number>>
}

/** The samples of one party since `startMs` (when watching began or it last set out or arrived), oldest first. */
export interface LiveWindow {
  partyId: PartyId
  startMs: number
  buckets: readonly LiveBucket[]
  /** The sums of `buckets`. */
  totals: LiveTotals
}

export interface LiveRates {
  baseExpPerHour: number
  jobExpPerHour: number
  killsPerHour: number
  /** Each member's own base exp per hour (for the leader's time to its next level). */
  baseByCharacter: Record<string, number>
}

const NO_TOTALS: LiveTotals = { base: 0, job: 0, kills: 0, baseBy: {} }

/** An empty window for a party, measuring from `atMs` (game time). */
export function startLive(partyId: PartyId, atMs: number): LiveWindow {
  return { partyId, startMs: atMs, buckets: [], totals: NO_TOTALS }
}

/** A monster's id in a fight (`m1`, `m12`); characters and companions have other ids. */
const MONSTER_ID = /^m\d+$/

/** Totals plus (sign 1) or minus (sign -1) one bucket. */
function addBucket(totals: { base: number; job: number; kills: number; baseBy: Record<string, number> }, bucket: LiveBucket, sign: 1 | -1): void {
  totals.kills += sign * bucket.kills
  for (const id in bucket.exp) {
    const pair = bucket.exp[id]!
    totals.base += sign * pair.base
    totals.job += sign * pair.job
    const left = (totals.baseBy[id] ?? 0) + sign * pair.base
    if (left === 0) delete totals.baseBy[id]
    else totals.baseBy[id] = left
  }
}

/**
 * The window with a step's events added (`members`: the party's character ids). Setting out or arriving starts it
 * again from that moment, so the numbers are always the current map's. Buckets older than the window are dropped and
 * taken off the totals. With nothing to add or drop, the very same window comes back.
 */
export function addLive(window: LiveWindow, events: readonly GameEvent[], members: readonly string[], nowMs: number): LiveWindow {
  let startMs = window.startMs
  let buckets: LiveBucket[] | null = null
  let totals: { base: number; job: number; kills: number; baseBy: Record<string, number> } | null = null
  const own = (): { list: LiveBucket[]; sums: NonNullable<typeof totals> } => {
    buckets ??= [...window.buckets]
    totals ??= { ...window.totals, baseBy: { ...window.totals.baseBy } }
    return { list: buckets, sums: totals }
  }
  const bucketAt = (atMs: number): LiveBucket => {
    const { list } = own()
    const at = Math.floor(atMs / BUCKET_MS) * BUCKET_MS
    const last = list.at(-1)
    if (last !== undefined && last.atMs === at) {
      const copy = { ...last, exp: { ...last.exp } }
      list[list.length - 1] = copy
      return copy
    }
    const fresh: LiveBucket = { atMs: at, kills: 0, exp: {} }
    list.push(fresh)
    return fresh
  }
  for (const event of events) {
    switch (event.kind) {
      case 'travelStarted':
      case 'arrived':
        if (event.partyId !== window.partyId) break
        startMs = event.atMs
        buckets = []
        totals = { base: 0, job: 0, kills: 0, baseBy: {} }
        break
      case 'exp': {
        if (!members.includes(event.characterId) || (event.base === 0 && event.job === 0)) break
        const bucket = bucketAt(event.atMs)
        const before = bucket.exp[event.characterId] ?? { base: 0, job: 0 }
        ;(bucket.exp as Record<string, { base: number; job: number }>)[event.characterId] = { base: before.base + event.base, job: before.job + event.job }
        addBucket(own().sums, { atMs: 0, kills: 0, exp: { [event.characterId]: { base: event.base, job: event.job } } }, 1)
        break
      }
      case 'death':
        if (event.partyId !== window.partyId || !MONSTER_ID.test(event.id)) break
        bucketAt(event.atMs).kills += 1
        own().sums.kills += 1
        break
      default:
        break
    }
  }
  // Drop what fell out of the window (oldest first, so only the front is looked at).
  const from = nowMs - LIVE_WINDOW_MS
  const current = buckets ?? window.buckets
  let drop = 0
  while (drop < current.length && current[drop]!.atMs <= from) drop++
  if (drop > 0) {
    const { list, sums } = own()
    for (let at = 0; at < drop; at++) addBucket(sums, list[at]!, -1)
    list.splice(0, drop)
  }
  if (buckets === null && totals === null && startMs === window.startMs) return window
  return { partyId: window.partyId, startMs, buckets: buckets ?? window.buckets, totals: totals ?? window.totals }
}

/**
 * The window's earnings per hour at `nowMs`; null until a minute of game time is covered. O(1) when the window was
 * last fed at `nowMs` (every frame); a later `nowMs` leaves the stale buckets out by walking them.
 */
export function liveRates(window: LiveWindow, nowMs: number): LiveRates | null {
  const from = Math.max(window.startMs, nowMs - LIVE_WINDOW_MS)
  const covered = nowMs - from
  if (covered < LIVE_MIN_MS) return null
  let totals: LiveTotals = window.totals
  const first = window.buckets[0]
  if (first !== undefined && first.atMs <= nowMs - LIVE_WINDOW_MS) {
    const sums = { ...totals, baseBy: { ...totals.baseBy } }
    for (const bucket of window.buckets) {
      if (bucket.atMs > nowMs - LIVE_WINDOW_MS) break
      addBucket(sums, bucket, -1)
    }
    totals = sums
  }
  const perHour = (amount: number): number => Math.round((amount * 3_600_000) / covered)
  const baseByCharacter: Record<string, number> = {}
  for (const id in totals.baseBy) baseByCharacter[id] = perHour(totals.baseBy[id]!)
  return { baseExpPerHour: perHour(totals.base), jobExpPerHour: perHour(totals.job), killsPerHour: perHour(totals.kills), baseByCharacter }
}
