import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, play } from '../engine/test-kit.ts'
import { playerFighter } from '../engine/fighter.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import type { GameEvent } from '../fight/events.ts'
import type { GameState } from '../state/types.ts'
import { homunculusRow, newHomunculus } from './homunculus.ts'
import { gameWith, withCharacter, withPet, withStorage } from './test-kit.ts'
import { nextUpkeepAt, upkeep } from './upkeep.ts'

const data = loadTestData()
const SECOND = 1_000
const MINUTE = 60_000
const HOUR = 3_600_000
const PORING = 1002
/** Picky: eats Red Herb (507), which the Lunatics of prt_fild08 drop. */
const PICKY = 1049
const APPLE_JUICE = 531
const PET_FOOD = 537
const JELLOPY = 909
const CLOVER = 705

/**
 * Three characters sharing too little food and zeny, so that the order of the ticks matters: c1 an Alchemist with a
 * Lif and a Poring, c2 with a Poring and a grade 3 Archer on autoRenew, c3 with a Lif only. Stored times are
 * staggered (one is fractional, as a hand-edited save might hold).
 */
function crowded(): GameState {
  const lif = homunculusRow(data, 'Lif')
  if (lif === undefined) throw new Error('no Lif')
  let state = gameWith(data, 3)
  state = withCharacter(state, 'c1', { job: 'Alchemist', homunculus: newHomunculus(lif, 0) })
  state = withCharacter(state, 'c2', { baseLevel: 40 })
  state = withCharacter(state, 'c3', { homunculus: { ...newHomunculus(lif, 0), nextHungerAtMs: 30_500.5 } })
  state = withPet(state, 'c1', { id: 'pet1', mobId: PORING })
  state = withPet(state, 'c2', { id: 'pet2', mobId: PORING, hunger: 60, intimacy: 900 }, 45_000)
  state = withStorage(state, { [APPLE_JUICE]: 25, [PET_FOOD]: 30 }, 21_000 * 6)
  const hired = applyCommand(state, data, { kind: 'hireMercenary', characterId: 'c2', type: 'Archer', grade: 3, autoRenew: true })
  if (hired.error !== null) throw new Error(hired.error.message)
  return hired.state
}

function sliced(state: GameState, totalMs: number, stepMs: number): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  let current = state
  for (let from = 0; from < totalMs; from += stepMs) {
    const result = upkeep(current, data, from, Math.min(from + stepMs, totalMs))
    current = result.state
    events.push(...result.events)
  }
  return { state: current, events }
}

describe('upkeep is arithmetic over elapsed time', () => {
  it('8 hours in one call equal 28,800 calls of 1 second and 480 calls of 1 minute: same state, same food, same events', () => {
    const start = crowded()
    const once = upkeep(start, data, 0, 8 * HOUR)
    const bySecond = sliced(start, 8 * HOUR, SECOND)
    const byMinute = sliced(start, 8 * HOUR, MINUTE)
    expect(bySecond.state).toEqual(once.state)
    expect(byMinute.state).toEqual(once.state)
    expect(bySecond.events).toEqual(once.events)
    expect(byMinute.events).toEqual(once.events)
    // The test means something: food and zeny ran out on the way, and each stop was reported once.
    expect(once.state.account.storage.stacks[APPLE_JUICE]).toBeUndefined()
    expect(once.state.account.storage.stacks[PET_FOOD]).toBeUndefined()
    const stops = once.events.filter((e) => e.kind === 'upkeepStopped').map((e) => (e.kind === 'upkeepStopped' ? `${e.characterId}:${e.companion}:${e.reason}` : ''))
    expect(stops.sort()).toEqual(['c1:homunculus:noFood', 'c1:pet:noFood', 'c2:mercenary:noZeny', 'c2:pet:noFood', 'c3:homunculus:noFood'])
    expect(once.events.filter((e) => e.kind === 'petLoyal')).toHaveLength(1)
    // Events come in time order.
    const times = once.events.map((e) => e.atMs)
    expect([...times].sort((a, b) => a - b)).toEqual(times)
  })

  it('advance gives the same state for 8 hours in one step and in 480 steps of a minute', () => {
    const start = crowded()
    const once = advance(start, data, 8 * HOUR)
    let current = start
    const events: GameEvent[] = []
    for (let n = 0; n < 480; n++) {
      const result = advance(current, data, MINUTE)
      current = result.state
      events.push(...result.events)
    }
    expect(current).toEqual(once.state)
    expect(events).toEqual(once.events)
    expect(once.state.clockMs).toBe(8 * HOUR)
    // advance did the same upkeep as one upkeep call over the same time.
    const plain = upkeep(start, data, 0, 8 * HOUR).state
    expect(once.state.characters).toEqual(plain.characters)
    expect(once.state.account).toEqual(plain.account)
  })

  it('terminates on absurd stored times', () => {
    const start = crowded()
    const c1 = start.characters.c1
    if (c1?.homunculus == null) throw new Error('no homunculus')
    const odd = withCharacter(start, 'c1', { homunculus: { ...c1.homunculus, nextHungerAtMs: -5.5, hunger: 1e9 } })
    const result = upkeep(odd, data, 0, 1e15)
    expect(result.state.characters.c1?.homunculus?.hunger).toBeGreaterThanOrEqual(0)
    expect(nextUpkeepAt(result.state, data)).toBeGreaterThan(0)
    expect(upkeep(start, data, 10, 10).state).toBe(start)
  })

  it('caps its work: stops cleanly with one upkeepCapped, and later calls finish the same work', () => {
    // c1 has a grade 1 mercenary on autoRenew and no zeny: a retry every 30 minutes, each one step.
    const broke = withStorage(contractOnly(), {}, 0)
    const whole = upkeep(broke, data, 0, 10 * HOUR)
    const capped = upkeep(broke, data, 0, 10 * HOUR, true, 5)
    expect(capped.events.filter((e) => e.kind === 'upkeepCapped')).toEqual([{ kind: 'upkeepCapped', atMs: 10 * HOUR, characterId: 'c1' }])
    // The order's next try stays where the work stopped: after the 5th step (the contract end and 4 retries).
    expect(capped.state.characters.c1?.mercenaryOrder?.retryAtMs).toBe(30 * MINUTE + 5 * 30 * MINUTE)
    let current = capped.state
    for (let n = 0; n < 10; n++) current = upkeep(current, data, 10 * HOUR, 10 * HOUR + 1, true, 5).state
    expect(current.characters).toEqual(upkeep(whole.state, data, 10 * HOUR, 10 * HOUR + 1).state.characters)
  })
})

/** A character with a grade 1 Swordman on autoRenew, idle, with 7,000 zeny for the first hire. */
function contractOnly(): GameState {
  const state = withStorage(withCharacter(gameWith(data), 'c1', { baseLevel: 40 }), {}, 7_000)
  const hired = applyCommand(state, data, { kind: 'hireMercenary', characterId: 'c1', type: 'Swordman', grade: 1, autoRenew: true })
  if (hired.error !== null) throw new Error(hired.error.message)
  return hired.state
}

describe('advance stops only where upkeep meets the rest of the game', () => {
  it('keeps diagnostics local to each caller and leaves simulation results unchanged', () => {
    const start = withStorage(withPet(farmingParty(1), 'c1', { id: 'pet1', mobId: PORING, hunger: 20 }, 1000), { [APPLE_JUICE]: 1000 }, 100_000_000)
    const first = { upkeepSplits: 0 }
    const second = { upkeepSplits: 0 }
    const observed = advance(start, data, 10 * MINUTE, undefined, { diagnostics: first })
    expect(first.upkeepSplits).toBeGreaterThan(0)
    expect(second.upkeepSplits).toBe(0)
    expect(advance(start, data, 10 * MINUTE, undefined, { diagnostics: second })).toEqual(observed)
    expect(second).toEqual(first)
    expect(advance(start, data, 10 * MINUTE)).toEqual(observed)
  })
  /** `count` Knights in one party farming prt_fild08 (they never die there). */
  function farmingParty(count: number): GameState {
    let state = debugGame(5)
    for (let n = 0; n < count; n++) state = addCharacter(state, data, { ...KNIGHT, name: `K${n}` }).state
    for (let n = 2; n <= count; n++) state = play(state, data, { kind: 'assignToParty', characterId: `c${n}`, partyId: 'p1' })
    return farmAt(state, data, 'prt_fild08')
  }

  /** A Poring out with each of the first `count` characters, staggered by a second, and food that lasts. */
  function withPorings(state: GameState, count: number): GameState {
    for (let n = 1; n <= count; n++) state = withPet(state, `c${n}`, { id: `pet${n}`, mobId: PORING }, 60_000 + n * 1_000)
    return withStorage(state, { [APPLE_JUICE]: 100_000 }, 100_000_000)
  }

  function timed(state: GameState, ms: number): { state: GameState; ms: number; splits: number } {
    const diagnostics = { upkeepSplits: 0 }
    const t0 = performance.now()
    const result = advance(state, data, ms, undefined, { collectEvents: false, diagnostics })
    return { state: result.state, ms: performance.now() - t0, splits: diagnostics.upkeepSplits }
  }

  const DAY = 24 * HOUR
/** Wall-clock checks run only in `pnpm bench` (serial, vitest.bench.config.ts); the parallel suite skips them. */
const BENCH = process.env.RO_IDLE_BENCH === '1'

  it('30 days idle with 12 fed pets: under 3 s and few splits', () => {
    const start = withPorings(gameWith(data, 12), 12)
    const run = timed(start, 30 * DAY)
    console.log(`30 days idle, 12 fed pets: ${run.ms.toFixed(0)} ms, ${run.splits} splits`)
    if (BENCH) expect(run.ms).toBeLessThan(3_000)
    expect(run.splits).toBeLessThan(60_000)
    // The pets were really fed all month (Poring: a feeding about every 7 minutes).
    expect(100_000 - (run.state.account.storage.stacks[APPLE_JUICE] ?? 0)).toBeGreaterThan(70_000)
    expect(run.state.account.pets?.pet12?.hunger).toBeGreaterThan(0)
    // With no party able to change anything, advance is one upkeep call over the whole month.
    expect(run.state).toEqual({ ...upkeep(start, data, 0, 30 * DAY, false).state, clockMs: 30 * DAY })
  })

  it('30 days idle with 12 starving pets and no party active: under 3 s', () => {
    const fed = withPorings(gameWith(data, 12), 12)
    const start = { ...fed, account: { ...fed.account, storage: { ...fed.account.storage, stacks: {} } } }
    const run = timed(start, 30 * DAY)
    console.log(`30 days idle, 12 starving pets: ${run.ms.toFixed(0)} ms, ${run.splits} splits`)
    if (BENCH) expect(run.ms).toBeLessThan(3_000)
    expect(run.state.account.pets?.pet1?.intimacy).toBe(1)
  })

  it.skipIf(!BENCH)('8 h of a 12-member farming party, each with a pet and an autoRenew mercenary: under 8 × the run without + 200 ms', () => {
    timed(farmingParty(1), HOUR) // warm-up
    const plain = farmingParty(12)
    let companions = withPorings(plain, 12)
    for (let n = 1; n <= 12; n++) companions = play(companions, data, { kind: 'hireMercenary', characterId: `c${n}`, type: 'Swordman', grade: 1, autoRenew: true })
    const without = timed(plain, 8 * HOUR)
    const withThem = timed(companions, 8 * HOUR)
    console.log(`8 h party of 12: without companions ${without.ms.toFixed(0)} ms; with 12 pets + 12 mercenaries ${withThem.ms.toFixed(0)} ms, ${withThem.splits} splits`)
    // Re-based from 1.5 × (F4, 2026-11-25): since stage 6 Task 6 each mercenary starts a Decrease AGI cast in every
    // fight, so a fight has about 8 × the actions (companions/combatant.test.ts, speed). Measured 2.6-5.1 × (one run each) on a
    // loaded PC; catch-up by rates is not hurt (8 h with 6 mercenaries: 0.35 s of the 8 s budget).
    expect(withThem.ms).toBeLessThan(8 * without.ms + 200)
    expect(withThem.state.characters.c12?.mercenary).not.toBeNull()
  })

  it('a starving pet is fed at its first hunger tick at which food exists, food brought by drops: the same however time is sliced', () => {
    // A Picky (eats Red Herb, which the Lunatics of prt_fild08 drop) starving with no food; auto-sell of Jellopy and
    // a mercenary whose renewals wait for zeny that the sales bring.
    let start = farmingParty(1)
    start = withPet(start, 'c1', { id: 'pet1', mobId: PICKY, hunger: 0, intimacy: 912, upkeepStopped: 'noFood' }, 7_000)
    start = withStorage(start, {}, 7_000)
    start = play(start, data, { kind: 'hireMercenary', characterId: 'c1', type: 'Swordman', grade: 1, autoRenew: true })
    start = play(start, data, { kind: 'setAutoSellRules', rules: [{ itemId: JELLOPY, keep: 0 }, { itemId: CLOVER, keep: 0 }] })
    start = withStorage(start, {}, 6_995)
    const once = advance(start, data, HOUR)
    const sliced = (stepMs: number): { state: GameState; events: GameEvent[] } => {
      let current = start
      const events: GameEvent[] = []
      for (let at = 0; at < HOUR; at += stepMs) {
        const result = advance(current, data, stepMs)
        current = result.state
        events.push(...result.events)
      }
      return { state: current, events }
    }
    for (const stepMs of [MINUTE, 9 * SECOND]) {
      const result = sliced(stepMs)
      expect(result.state).toEqual(once.state)
      expect(result.events).toEqual(once.events)
    }
    // The test means something: the pet was fed from a drop, and a renewal waited for the sales.
    // (It starved below loyal, then Red Herbs dropped and it was fed back to loyal: a feeding from a drop.)
    expect(once.events.some((e) => e.kind === 'petLoyal')).toBe(true)
    expect(once.state.account.pets?.pet1?.intimacy).toBeGreaterThan(912)
    expect(once.events.some((e) => e.kind === 'mercenaryHired')).toBe(true)
    expect(once.events.some((e) => e.kind === 'upkeepStopped' && e.reason === 'noZeny')).toBe(true)
    expect(once.events.some((e) => e.kind === 'autoSold')).toBe(true)
  })
})

describe('a starving pet that falls below loyal in a live fight (Review finding 3)', () => {
  it('loses the loyal bonus at the tick that takes it to 907; the live fighter keeps its HP and SP', () => {
    let state = farmAt(addCharacter(debugGame(3), data, KNIGHT).state, data, 'prt_fild08')
    while (state.parties.p1?.encounter === null) state = advance(state, data, 100).state
    state = withPet(state, 'c1', { id: 'pet1', mobId: PORING, intimacy: 912 })
    state = play(state, data, { kind: 'assignPet', characterId: 'c1', petId: null }, { kind: 'assignPet', characterId: 'c1', petId: 'pet1' })
    const pet = state.account.pets?.pet1
    if (pet === undefined) throw new Error('no pet')
    state = { ...state, account: { ...state.account, pets: { pet1: { ...pet, hunger: 0, upkeepStopped: 'noFood', nextHungerAtMs: state.clockMs + 5 } } } }
    const live = (s: GameState) => s.parties.p1?.encounter?.players.find((f) => f.id === 'c1')
    const before = live(state)
    if (before === undefined) throw new Error('not fighting')
    const after = live(upkeep(state, data, state.clockMs, state.clockMs + 5).state)
    expect(before.stats.luk - (after?.stats.luk ?? 0)).toBe(2)
    expect(after?.critical).toBeLessThan(before.critical)
    expect({ hp: after?.hp, sp: after?.sp }).toEqual({ hp: before.hp, sp: before.sp })
  })
})

describe('Review Focus 3: upkeep stops quietly; nothing goes negative, nothing is lost, no party is held', () => {
  const lif = homunculusRow(data, 'Lif')
  if (lif === undefined) throw new Error('no Lif')

  /**
   * A sturdy level 50 character farming prt_fild08 (it does not die there) with a pet, a homunculus and a grade 1
   * mercenary on autoRenew.
   */
  function farming(extra: Partial<Parameters<typeof withCharacter>[2]> = {}, stacks: Record<number, number> = {}, zeny = 0): GameState {
    let state = withCharacter(gameWith(data), 'c1', {
      baseLevel: 50,
      stats: { str: 60, agi: 60, vit: 60, int: 1, dex: 50, luk: 1 },
      homunculus: newHomunculus(lif as NonNullable<typeof lif>, 0)
    })
    const c1 = state.characters.c1 as NonNullable<typeof state.characters.c1>
    state = withCharacter(state, 'c1', withFullHpSp(c1, playerFighter(c1, state, data)))
    state = withPet(state, 'c1', { id: 'pet1', mobId: PORING })
    state = withStorage(state, stacks, 7_000)
    const hired = applyCommand(state, data, { kind: 'hireMercenary', characterId: 'c1', type: 'Swordman', grade: 1, autoRenew: true })
    if (hired.error !== null) throw new Error(hired.error.message)
    return farmAt(withStorage(withCharacter(hired.state, 'c1', extra), {}, zeny), data, 'prt_fild08')
  }

  function checkNothingLost(state: GameState): void {
    const c1 = state.characters.c1
    expect(state.account.zeny).toBeGreaterThanOrEqual(0)
    expect(Object.values(state.account.storage.stacks).every((n) => n > 0)).toBe(true)
    expect(state.account.pets?.pet1?.intimacy).toBeGreaterThanOrEqual(1)
    expect(state.account.pets?.pet1?.hunger).toBeGreaterThanOrEqual(0)
    expect(c1?.petId).toBe('pet1')
    expect(c1?.homunculus?.intimacy).toBeGreaterThanOrEqual(100)
    expect(c1?.homunculus?.hunger).toBeGreaterThanOrEqual(0)
    expect(c1?.homunculus?.alive).toBe(true)
    expect(c1?.mercenaryOrder).not.toBeNull()
    expect(state.parties.p1?.activity.kind).not.toBe('held')
  }

  it('no food: one upkeepStopped for the pet and one for the homunculus; the party farms on', () => {
    const result = advance(farming({}, {}, 7_000 * 20), data, 2 * HOUR)
    const stops = result.events.filter((e) => e.kind === 'upkeepStopped')
    expect(stops.map((e) => (e.kind === 'upkeepStopped' ? `${e.companion}:${e.reason}` : '')).sort()).toEqual(['homunculus:noFood', 'pet:noFood'])
    expect(result.events.some((e) => e.kind === 'encounterStart')).toBe(true)
    checkNothingLost(result.state)
  })

  it('no zeny for the contract: one upkeepStopped, the order is kept', () => {
    const result = advance(farming({}, { [APPLE_JUICE]: 100, [PET_FOOD]: 100 }, 0), data, 2 * HOUR)
    const stops = result.events.filter((e) => e.kind === 'upkeepStopped')
    expect(stops).toEqual([{ kind: 'upkeepStopped', atMs: 1_800_000, characterId: 'c1', companion: 'mercenary', reason: 'noZeny' }])
    expect(result.state.characters.c1?.mercenary).toBeNull()
    checkNothingLost(result.state)
  })

  it('advance with a party fighting and companion upkeep is still the same however time is sliced', () => {
    // The pet is one feeding short of loyal, so its bonus changes in the middle of the farming.
    const start = withPet(farming({}, { [APPLE_JUICE]: 100, [PET_FOOD]: 100 }, 7_000 * 20), 'c1', { id: 'pet1', mobId: PORING, intimacy: 900 })
    const once = advance(start, data, HOUR)
    let current = start
    const events: GameEvent[] = []
    for (let n = 0; n < 60; n++) {
      const result = advance(current, data, MINUTE)
      current = result.state
      events.push(...result.events)
    }
    expect(current).toEqual(once.state)
    expect(events).toEqual(once.events)
    expect(once.events.some((e) => e.kind === 'petLoyal')).toBe(true)
    expect(once.events.filter((e) => e.kind === 'encounterStart').length).toBeGreaterThan(10)
  })

  /**
   * This departs from the plan's "with the owner dead the upkeep stops": the engine does the feeding and the renewing,
   * not the owner, and in the reference a dead owner's pet keeps getting hungry (its hunger timer runs on). So upkeep
   * reads no character's HP; Review Focus 3's guarantee holds in this form: nothing goes negative, nothing is lost and
   * no party is held.
   */
  it('the Alchemist dead (HP 0): the upkeep simply goes on; nothing goes negative, nothing is lost, no party is held', () => {
    const dead = farming({ job: 'Alchemist', hp: 0 }, { [APPLE_JUICE]: 100, [PET_FOOD]: 100 }, 7_000 * 20)
    const alive = withCharacter(dead, 'c1', { hp: 40 })
    const result = upkeep(dead, data, 0, 2 * HOUR)
    expect(result.events.filter((e) => e.kind === 'upkeepStopped')).toEqual([])
    // Fed, renewed and hungry exactly as with the owner alive.
    const living = upkeep(alive, data, 0, 2 * HOUR)
    expect(result.state.account).toEqual(living.state.account)
    expect({ ...result.state.characters.c1, hp: 40 }).toEqual(living.state.characters.c1)
    expect(result.events).toEqual(living.events)
    expect(result.state.account.pets?.pet1?.hunger).toBeLessThan(100)
    expect(result.state.account.storage.stacks[APPLE_JUICE]).toBeLessThan(100)
    expect(result.state.characters.c1?.mercenary).not.toBeNull()
    checkNothingLost(result.state)
    checkNothingLost(advance(dead, data, 2 * HOUR).state)
  })
})
