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

/** The samples of one party since `startMs` (when watching began or it last set out or arrived), oldest first. */
export interface LiveWindow {
  partyId: PartyId
  startMs: number
  buckets: readonly LiveBucket[]
}

export interface LiveRates {
  baseExpPerHour: number
  jobExpPerHour: number
  killsPerHour: number
  /** Each member's own base exp per hour (for the leader's time to its next level). */
  baseByCharacter: Record<string, number>
}

/** An empty window for a party, measuring from `atMs` (game time). */
export function startLive(partyId: PartyId, atMs: number): LiveWindow {
  return { partyId, startMs: atMs, buckets: [] }
}

/** A monster's id in a fight (`m1`, `m12`); characters and companions have other ids. */
const MONSTER_ID = /^m\d+$/

/**
 * The window with a step's events added (`members`: the party's character ids). Setting out or arriving starts it
 * again from that moment, so the numbers are always the current map's. Buckets older than the window are dropped.
 * With nothing to add, the very same window comes back.
 */
export function addLive(window: LiveWindow, events: readonly GameEvent[], members: readonly string[], nowMs: number): LiveWindow {
  let startMs = window.startMs
  let buckets: LiveBucket[] | null = null
  const own = (): LiveBucket[] => (buckets ??= [...window.buckets])
  const bucketAt = (atMs: number): LiveBucket => {
    const list = own()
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
        break
      case 'exp': {
        if (!members.includes(event.characterId) || (event.base === 0 && event.job === 0)) break
        const bucket = bucketAt(event.atMs)
        const before = bucket.exp[event.characterId] ?? { base: 0, job: 0 }
        ;(bucket.exp as Record<string, { base: number; job: number }>)[event.characterId] = { base: before.base + event.base, job: before.job + event.job }
        break
      }
      case 'death':
        if (event.partyId !== window.partyId || !MONSTER_ID.test(event.id)) break
        bucketAt(event.atMs).kills += 1
        break
      default:
        break
    }
  }
  if (buckets === null && startMs === window.startMs) {
    // Nothing new; still drop what fell out of the window, but only when something did.
    const from = nowMs - LIVE_WINDOW_MS
    if (window.buckets.length === 0 || window.buckets[0]!.atMs > from) return window
    return { ...window, buckets: window.buckets.filter((bucket) => bucket.atMs > from) }
  }
  const from = nowMs - LIVE_WINDOW_MS
  const kept = (buckets ?? window.buckets).filter((bucket) => bucket.atMs > from)
  return { partyId: window.partyId, startMs, buckets: kept }
}

/** The window's earnings per hour at `nowMs`; null until a minute of game time is covered. */
export function liveRates(window: LiveWindow, nowMs: number): LiveRates | null {
  const from = Math.max(window.startMs, nowMs - LIVE_WINDOW_MS)
  const covered = nowMs - from
  if (covered < LIVE_MIN_MS) return null
  let base = 0
  let job = 0
  let kills = 0
  const byCharacter: Record<string, number> = {}
  for (const bucket of window.buckets) {
    if (bucket.atMs <= nowMs - LIVE_WINDOW_MS) continue
    kills += bucket.kills
    for (const [id, pair] of Object.entries(bucket.exp)) {
      base += pair.base
      job += pair.job
      byCharacter[id] = (byCharacter[id] ?? 0) + pair.base
    }
  }
  const perHour = (amount: number): number => Math.round((amount * 3_600_000) / covered)
  const baseByCharacter: Record<string, number> = {}
  for (const [id, amount] of Object.entries(byCharacter)) baseByCharacter[id] = perHour(amount)
  return { baseExpPerHour: perHour(base), jobExpPerHour: perHour(job), killsPerHour: perHour(kills), baseByCharacter }
}
