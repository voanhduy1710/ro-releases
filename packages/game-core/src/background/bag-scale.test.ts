import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { KNIGHT, addCharacter, characterIn, debugGame, farmAt, play } from '../engine/test-kit.ts'
import type { GameState, PartyRates } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { drawBagScale } from './chunk.ts'
import { measureRates, replayRunOut } from './measure.ts'
import { emptyBackground, invalidateRates, zeroRates } from './rates.ts'
import { potionSwordman } from './test-kit.ts'

const data = loadTestData()
const MINUTE = 60_000
const RED_POTION = 501

const withBags = (bagMs: number[]): PartyRates => ({ ...zeroRates(0, 1), bagMs })

describe('drawBagScale: the scale of a new bag', () => {
  it('is null with no bag, one bag, or no bag list at all (older rates)', () => {
    expect(drawBagScale(withBags([]), 0.5)).toBeNull()
    expect(drawBagScale(withBags([300]), 0.5)).toBeNull()
    const old = { ...zeroRates(0, 1) } as Partial<PartyRates>
    delete old.bagMs
    expect(drawBagScale(old as PartyRates, 0.5)).toBeNull()
  })

  it('is null when the bags add up to nothing', () => {
    expect(drawBagScale(withBags([0, 0]), 0.3)).toBeNull()
  })

  it('is null when the bag picked is empty, though the others are not', () => {
    expect(drawBagScale(withBags([0, 400]), 0)).toBeNull()
    expect(drawBagScale(withBags([0, 400]), 0.5)).toBe(2)
  })

  it('is the picked bag over the mean of the bags', () => {
    expect(drawBagScale(withBags([100, 300]), 0)).toBe(0.5)
    expect(drawBagScale(withBags([100, 300]), 0.49)).toBe(0.5)
    expect(drawBagScale(withBags([100, 300]), 0.5)).toBe(1.5)
    expect(drawBagScale(withBags([100, 100, 100]), 0.7)).toBe(1)
  })

  it('picks the last bag for u just under 1, and keeps in range for u of 1 (outside the contract)', () => {
    expect(drawBagScale(withBags([100, 300]), 1 - Number.EPSILON)).toBe(1.5)
    expect(drawBagScale(withBags([100, 300, 200]), 0.999999)).toBe(1)
    expect(drawBagScale(withBags([100, 300]), 1)).toBe(1.5)
  })
})

describe('drawBagScale with bags cut short (review L7: product-limit shares)', () => {
  const rates = (bagMs: number[], cutBagMs: number[]): PartyRates => ({ ...zeroRates(0, 1), bagMs, cutBagMs })

  it('is null with fewer than two whole bags, however many were cut', () => {
    expect(drawBagScale(rates([100], [200, 300]), 0.5)).toBeNull()
  })

  it('draws as with no cut bag when every cut bag is shorter than every whole one', () => {
    expect(drawBagScale(rates([100, 300], [50]), 0.2)).toBe(0.5)
    expect(drawBagScale(rates([100, 300], [50]), 0.7)).toBe(1.5)
  })

  it('gives the share of a bag cut short to the whole bags longer than it', () => {
    // 100 takes 1/3; the bag cut at 200 leaves one bag not passed, so 300 takes the 2/3 left. Mean 100/3 + 200.
    const mean = 100 / 3 + 200
    expect(drawBagScale(rates([100, 300], [200]), 0)).toBeCloseTo(100 / mean, 12)
    expect(drawBagScale(rates([100, 300], [200]), 0.3)).toBeCloseTo(100 / mean, 12)
    expect(drawBagScale(rates([100, 300], [200]), 0.34)).toBeCloseTo(300 / mean, 12)
    expect(drawBagScale(rates([100, 300], [200]), 1 - Number.EPSILON)).toBeCloseTo(300 / mean, 12)
  })

  it('gives what is left to the longest bag when it was cut short', () => {
    // 100 and 300 take 1/3 each; the 1/3 left goes to the bag cut at 500. Mean (100 + 300 + 500) / 3 = 300.
    expect(drawBagScale(rates([100, 300], [500]), 0.1)).toBeCloseTo(1 / 3, 12)
    expect(drawBagScale(rates([100, 300], [500]), 0.5)).toBeCloseTo(1, 12)
    expect(drawBagScale(rates([100, 300], [500]), 0.9)).toBeCloseTo(5 / 3, 12)
  })

  it('counts a whole bag before a cut one of the same length, in any order given', () => {
    // 200 (whole) takes 1/3, the cut 200 leaves one bag, 400 takes 2/3: mean 200/3 + 800/3 = 1000/3.
    expect(drawBagScale(rates([400, 200], [200]), 0.2)).toBeCloseTo(0.6, 12)
    expect(drawBagScale(rates([200, 400], [200]), 0.5)).toBeCloseTo(1.2, 12)
  })

  it('has a mean scale of 1 over its shares, so the items are used at the measured rate on average', () => {
    const r = rates([90, 120, 240, 400], [60, 150, 500, 30])
    let mean = 0
    const steps = 100_000
    for (let i = 0; i < steps; i++) mean += drawBagScale(r, (i + 0.5) / steps) ?? 0
    expect(mean / steps).toBeCloseTo(1, 3)
  })
})

/** A Knight with 10 Red Potions drinking 20 an hour by rates whose bags all last 100 ms (scale 1 whichever is drawn). */
function potionKnight(): GameState {
  let state = addCharacter(debugGame(), data, { ...KNIGHT, carried: { Red_Potion: 10 } }).state
  state = play(state, data, { kind: 'setRestock', characterId: 'c1', rules: [{ itemId: RED_POTION, amount: 10 }] }, { kind: 'debugGiveZeny', amount: 100_000 })
  state = farmAt(state, data, 'prt_fild08')
  const party = state.parties.p1!
  const rates: PartyRates = { ...zeroRates(state.clockMs, 600_000), usedPerHour: { c1: { [RED_POTION]: 20 } }, bagMs: [100, 100] }
  const background = { ...emptyBackground(1), rates, anchorMs: state.clockMs }
  return { ...state, parties: { ...state.parties, p1: { ...party, encounter: null, activity: { kind: 'fighting', nextEncounterAtMs: null }, background } } }
}

describe('the bag scale is cleared when the bag is filled again', () => {
  it('is drawn with the first chunk and cleared by the trip to town for a restock', () => {
    const state = potionKnight()
    expect(state.parties.p1?.background?.bagScale ?? null).toBeNull()
    const early = advance(state, data, 10 * MINUTE, [])
    expect(early.state.parties.p1?.background?.bagScale).toBe(1)
    // The potions are gone at 30 minutes: the chunk ends, the party leaves for town and its bag scale is dropped.
    const atTrip = advance(early.state, data, 20 * MINUTE, [])
    expect(atTrip.state.parties.p1?.activity.kind).toBe('travelling')
    expect(characterIn(atTrip.state, 'c1').carried[RED_POTION]).toBeUndefined()
    expect(atTrip.state.parties.p1?.background?.bagScale).toBeNull()
  })

  it('is cleared by a wipe at the end of a chunk', () => {
    const state = potionKnight()
    const start = state.clockMs
    const party = state.parties.p1!
    const bg = party.background!
    const chunk = { startMs: start, endMs: start + 10 * MINUTE, paidToMs: start, wipeAtMs: start + 10 * MINUTE }
    const primed: GameState = { ...state, parties: { ...state.parties, p1: { ...party, background: { ...bg, bagScale: 1.5, chunk } } } }
    const before = advance(primed, data, 10 * MINUTE - 1, [])
    expect(before.events.some((e) => e.kind === 'partyWiped')).toBe(false)
    expect(before.state.parties.p1?.background?.bagScale).toBe(1.5)
    const after = advance(before.state, data, 1, [])
    expect(after.events.some((e) => e.kind === 'partyWiped')).toBe(true)
    expect(after.state.parties.p1?.background?.bagScale).toBeNull()
  })
})

describe('the bag scale is kept while the party carries the same bag (review L7)', () => {
  /** potionKnight fighting by rates with a scale of its bag already drawn, other than 1. */
  function midBag(): GameState {
    const state = potionKnight()
    const party = state.parties.p1!
    return { ...state, parties: { ...state.parties, p1: { ...party, background: { ...party.background!, bagScale: 0.4 } } } }
  }

  it('is kept when a change drops the rates: the next chunk measures again but draws no new scale', () => {
    const early = advance(midBag(), data, 5 * MINUTE, [])
    expect(early.state.parties.p1?.background?.bagScale).toBe(0.4)
    const changed = invalidateRates(early.state, 'p1')
    expect(changed.parties.p1?.background?.rates).toBeNull()
    expect(changed.parties.p1?.background?.bagScale).toBe(0.4)
    const later = advance(changed, data, 5 * MINUTE, [])
    const bg = later.state.parties.p1?.background
    expect(bg?.measures).toBe((early.state.parties.p1?.background?.measures ?? 0) + 1)
    expect(bg?.chunk).not.toBeNull()
    expect(bg?.bagScale).toBe(0.4)
  })

  it('is kept when the party is watched for a while and then goes back to the background', () => {
    const early = advance(midBag(), data, 5 * MINUTE, [])
    const watched = advance(early.state, data, 1_000, ['p1'])
    expect(watched.state.parties.p1?.background?.rates).toBeNull()
    expect(watched.state.parties.p1?.background?.bagScale).toBe(0.4)
  })

  it('is cleared when a watched party fills its bag in town, so the background draws a new one for the new bag', () => {
    const early = advance(midBag(), data, 5 * MINUTE, [])
    const watched = advance(early.state, data, 1_000, ['p1'])
    // Watched, the party is sent to town (a restock trip or a wipe ends there) and served blow by blow.
    const party = watched.state.parties.p1!
    const inTown: GameState = {
      ...watched.state,
      parties: { ...watched.state.parties, p1: { ...party, location: party.town, encounter: null, activity: { kind: 'restocking', doneAtMs: watched.state.clockMs + 1_000 } } }
    }
    expect(inTown.parties.p1?.background?.bagScale).toBe(0.4)
    const served = advance(inTown, data, 2_000, ['p1'])
    expect(served.events.some((e) => e.kind === 'restocked')).toBe(true)
    expect(served.state.parties.p1?.background?.bagScale).toBeNull()
    // Back in the background on its map it measures again and draws the new bag's own scale (not the old 0.4).
    const back = advance(served.state, data, 30 * MINUTE, [])
    const bg = back.state.parties.p1?.background
    expect(bg?.rates).not.toBeNull()
    const drawn = bg?.rates === null || bg?.rates === undefined ? null : drawBagScale(bg.rates, 0)
    expect(bg?.bagScale ?? null).not.toBe(0.4)
    if (drawn === null) expect(bg?.bagScale ?? null).toBeNull()
  })
})

describe('replayRunOut with no fight open', () => {
  const baseState = () => potionSwordman(data, 'pay_dun00', 40)

  it('has no outcome to replay for a party with nothing due: the end is -Infinity, no run is counted', () => {
    // Fighting by rates (no encounter, no search under way): `dueAtOf` is Infinity, so the end is before any step.
    const state = baseState()
    const party = { ...state.parties.p1!, encounter: null, activity: { kind: 'fighting' as const, nextEncounterAtMs: null } }
    expect(replayRunOut(state, data, party, 7)).toEqual({ runs: 0, wipes: 0 })
  })

  it('counts a party that is not fighting or resting as safe in every replay, with no wipe', () => {
    const state = baseState()
    const party = { ...state.parties.p1!, encounter: null, activity: { kind: 'idle' as const } }
    expect(replayRunOut(state, data, party, 7)).toEqual({ runs: tuning.runOutReplays, wipes: 0 })
  })

  it('is deterministic, never counts more runs than replays and leaves the state given alone', () => {
    const state = baseState()
    const text = JSON.stringify(state)
    const searching = state.parties.p1!
    expect(searching.encounter).toBeNull()
    const first = replayRunOut(state, data, searching, 11)
    expect(replayRunOut(state, data, searching, 11)).toEqual(first)
    expect(first.runs).toBeLessThanOrEqual(tuning.runOutReplays)
    expect(first.wipes).toBeLessThanOrEqual(first.runs)
    expect(JSON.stringify(state)).toBe(text)
  })
})

describe('a wipe in the last part of a replayed bag is a run-out, not also a plain wipe', () => {
  /** The sample measured with no replays, so that every run-out and wipe counted is the sample's own. */
  function sampleOnly(map: string, level: number, potions: number): PartyRates {
    const saved = tuning.runOutReplays
    Object.assign(tuning, { runOutReplays: 0 })
    try {
      return measureRates(potionSwordman(data, map, level, potions), data, 'p1')
    } finally {
      Object.assign(tuning, { runOutReplays: saved })
    }
  }

  it('a party that wipes at every run-out counts them all as run-out wipes and none as plain wipes', () => {
    const rates = sampleOnly('pay_dun01', 40, 3)
    expect(rates.runOuts).toBeGreaterThan(0)
    expect(rates.wipes).toBe(0)
    expect(rates.runOutWipes).toBe(rates.runOuts)
    // Each such wipe ended a whole bag, so it is in the bag lengths too.
    expect(rates.bagMs).toHaveLength(rates.runOuts)
  })

  it('every run-out is a trip to town or a run-out wipe, counted once, while plain wipes stay apart', () => {
    const rates = sampleOnly('pay_dun01', 30, 30)
    const trips = Math.round((rates.tripsPerHour * rates.sampleMs) / 3_600_000)
    expect(rates.wipes).toBeGreaterThan(0)
    expect(rates.runOutWipes).toBeGreaterThan(0)
    expect(rates.runOuts).toBe(trips + rates.runOutWipes)
    expect(rates.bagMs).toHaveLength(rates.runOuts)
    // Review L7: the bags the plain wipes cut short are kept apart, and with the whole ones they cover the sample.
    const cut = rates.cutBagMs ?? []
    expect(cut.length).toBeGreaterThan(0)
    expect(cut.length).toBeLessThanOrEqual(rates.wipes + 1)
    const sum = (list: number[]): number => list.reduce((a, b) => a + b, 0)
    expect(sum(rates.bagMs ?? []) + sum(cut)).toBe(rates.sampleMs)
  })
})

describe('drawBagScale is bounded by what a saved background accepts (review L3)', () => {
  const BOUND = 10_000

  it('without cut bags, one long bag among many empty ones is clamped to the bound', () => {
    const bags = [...Array.from({ length: 29_999 }, () => 0), 1000]
    expect(drawBagScale(withBags(bags), 1 - Number.EPSILON)).toBe(BOUND)
  })

  it('with cut bags, a long whole bag with a tiny share is clamped to the bound', () => {
    const rates: PartyRates = { ...zeroRates(0, 1), bagMs: [...Array.from({ length: 29_999 }, () => 1), 1_000_000], cutBagMs: [1] }
    expect(drawBagScale(rates, 1 - Number.EPSILON)).toBe(BOUND)
  })

  it('a scale below the bound is not touched', () => {
    expect(drawBagScale(withBags([100, 300]), 0.5)).toBe(1.5)
  })
})
