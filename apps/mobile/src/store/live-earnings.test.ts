import type { GameEvent } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { LIVE_MIN_MS, LIVE_WINDOW_MS, addLive, liveRates, startLive } from './live-earnings.ts'

const members = ['c1', 'c2']
const exp = (atMs: number, characterId: string, base: number, job: number): GameEvent => ({ kind: 'exp', atMs, characterId, base, job })
const kill = (atMs: number, id = 'm1', partyId = 'p1'): GameEvent => ({ kind: 'death', atMs, partyId, id })

describe('live earnings', () => {
  it('says nothing until a minute is covered, then sums per hour over the time covered', () => {
    let live = startLive('p1', 0)
    live = addLive(live, [exp(10_000, 'c1', 100, 50), exp(10_000, 'c2', 20, 10), kill(10_000)], members, 10_000)
    expect(liveRates(live, 59_999)).toBeNull()
    const rates = liveRates(live, LIVE_MIN_MS)!
    expect(rates.baseExpPerHour).toBe(120 * 60)
    expect(rates.jobExpPerHour).toBe(60 * 60)
    expect(rates.killsPerHour).toBe(60)
    expect(rates.baseByCharacter).toEqual({ c1: 6000, c2: 1200 })
  })

  it('counts only monster deaths of its party and exp of its members', () => {
    let live = startLive('p1', 0)
    live = addLive(live, [kill(1_000, 'c1'), kill(1_000, 'm2', 'p2'), exp(1_000, 'c9', 500, 500), kill(2_000, 'm3')], members, 2_000)
    const rates = liveRates(live, 60_000)!
    expect(rates.killsPerHour).toBe(60)
    expect(rates.baseExpPerHour).toBe(0)
  })

  it('keeps a rolling ten-minute window of game time', () => {
    let live = startLive('p1', 0)
    live = addLive(live, [exp(5_000, 'c1', 1_000, 0)], members, 5_000)
    live = addLive(live, [exp(LIVE_WINDOW_MS + 30_000, 'c1', 10, 0)], members, LIVE_WINDOW_MS + 30_000)
    const rates = liveRates(live, LIVE_WINDOW_MS + 30_000)!
    // The first sample is older than ten minutes: only the second counts, over the full window.
    expect(rates.baseExpPerHour).toBe(60)
  })

  it('starts again when the party sets out or arrives, so the numbers are the current map', () => {
    let live = startLive('p1', 0)
    live = addLive(live, [exp(5_000, 'c1', 1_000, 0)], members, 5_000)
    live = addLive(
      live,
      [{ kind: 'travelStarted', atMs: 70_000, partyId: 'p1', from: 'a', route: ['b'], to: 'map', arriveAtMs: 190_000, reason: 'toMap', zeny: 0 }],
      members,
      70_000
    )
    expect(liveRates(live, 100_000)).toBeNull()
    live = addLive(live, [{ kind: 'arrived', atMs: 190_000, partyId: 'p1', map: 'b', at: 'map' }, exp(200_000, 'c1', 30, 0)], members, 200_000)
    expect(live.startMs).toBe(190_000)
    expect(liveRates(live, 249_999)).toBeNull()
    expect(liveRates(live, 250_000)!.baseExpPerHour).toBe(30 * 60)
  })

  it('hands back the same window when no event counts', () => {
    const live = startLive('p1', 0)
    expect(addLive(live, [], members, 1_000)).toBe(live)
    expect(addLive(live, [{ kind: 'emotion', atMs: 1, partyId: 'p1', sourceId: 'm1', emotion: 1 }], members, 1_000)).toBe(live)
  })
})

describe('live earnings running totals (phase 2 fix round 2)', () => {
  it('keeps totals equal to the buckets in the window as old ones are pruned', () => {
    let live = startLive('p1', 0)
    let now = 0
    for (let second = 1; second <= 1_500; second++) {
      now = second * 1_000
      const events: GameEvent[] = [exp(now, second % 2 === 0 ? 'c1' : 'c2', second, 1)]
      if (second % 3 === 0) events.push(kill(now))
      live = addLive(live, events, members, now)
    }
    const kept = live.buckets
    expect(kept[0]!.atMs).toBeGreaterThan(now - LIVE_WINDOW_MS)
    let base = 0
    let job = 0
    let kills = 0
    for (const bucket of kept) {
      kills += bucket.kills
      for (const pair of Object.values(bucket.exp)) {
        base += pair.base
        job += pair.job
      }
    }
    expect(live.totals.base).toBe(base)
    expect(live.totals.job).toBe(job)
    expect(live.totals.kills).toBe(kills)
    const rates = liveRates(live, now)!
    expect(rates.baseExpPerHour).toBe(Math.round((base * 3_600_000) / LIVE_WINDOW_MS))
    expect(rates.killsPerHour).toBe(Math.round((kills * 3_600_000) / LIVE_WINDOW_MS))
  })

  it('reads the same rates later without a new step (stale buckets left out)', () => {
    let live = startLive('p1', 0)
    live = addLive(live, [exp(5_000, 'c1', 1_000, 0), exp(400_000, 'c1', 10, 0)], members, 400_000)
    // Ten minutes after the first sample, it no longer counts even though no step pruned it.
    expect(liveRates(live, 605_000)!.baseExpPerHour).toBe(60)
  })
})
