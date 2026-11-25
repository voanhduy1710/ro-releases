import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { KNIGHT, addCharacter, characterIn, debugGame, farmAt, play } from '../engine/test-kit.ts'
import type { GameState, PartyRates } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { drawBagScale } from './chunk.ts'
import { measureRates, replayRunOut } from './measure.ts'
import { emptyBackground, zeroRates } from './rates.ts'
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
  })
})
