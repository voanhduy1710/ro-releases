import { describe, expect, it } from 'vitest'
import { bossSpawns } from '../bosses/timers.ts'
import { withPet } from '../companions/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { KNIGHT, addCharacter, characterIn, debugGame, farmAt, pieceOf, play } from '../engine/test-kit.ts'
import type { GameEvent } from '../fight/events.ts'
import { itemId } from '../fight/test-kit.ts'
import type { Character, GameState, PartyRates } from '../state/types.ts'
import { travelMs } from '../world/map-graph.ts'
import { searchMs } from '../world/crowding.ts'
import { tuning } from '../tuning.ts'
import { MAX_LEVEL_BASE_EXP, MAX_LEVEL_JOB_EXP } from '../character/exp.ts'
import { advanceByRates, BACKGROUND_SUMMARY_KINDS } from './apply.ts'
import { emptyBackground, invalidateRates, isRateFighting, measureCount } from './rates.ts'
import { plannedNovice, potionSwordman } from './test-kit.ts'

const data = loadTestData()
const MINUTE = 60_000
const HOUR = 3_600_000
const PORING = 1002
const RED_POTION = 501

/** Rates as given (every other number 0), measured at the state's clock. */
function rates(state: GameState, given: Partial<PartyRates>): PartyRates {
  return {
    measuredAtMs: state.clockMs,
    sampleMs: 600_000,
    wholeCycles: true,
    killsPerHour: {},
    expPerHour: {},
    usedPerHour: {},
    zenyPerHour: 0,
    deathsPerHour: 0,
    fightShare: 0,
    wipes: 0,
    runOuts: 0,
    runOutWipes: 0,
    fightMs: 0,
    tripsPerHour: 0,
    standsAfterMs: null,
    ...given
  }
}

/** The state with party `p1` fighting by these rates from the clock on (no measurement will be made while they last). */
function withRates(state: GameState, given: Partial<PartyRates>, seed = 1, partyId = 'p1'): GameState {
  const party = state.parties[partyId]
  if (party === undefined) throw new Error(`no party ${partyId}`)
  const background = { ...emptyBackground(seed), rates: rates(state, given), anchorMs: state.clockMs }
  return {
    ...state,
    parties: { ...state.parties, [partyId]: { ...party, encounter: null, activity: { kind: 'fighting', nextEncounterAtMs: null }, background } }
  }
}

function change(state: GameState, id: string, changes: Partial<Character>): GameState {
  return { ...state, characters: { ...state.characters, [id]: { ...characterIn(state, id), ...changes } } }
}

/** `advance` in calls of `stepMs` up to `totalMs`, with every event. */
function inSteps(state: GameState, totalMs: number, stepMs: number, watch?: string[]): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  for (let done = 0; done < totalMs; done += stepMs) {
    const stepped = advance(state, data, Math.min(stepMs, totalMs - done), watch, { backgroundProgress: true })
    state = stepped.state
    events.push(...stepped.events)
  }
  return { state, events }
}

const withoutProgress = (events: GameEvent[]): GameEvent[] => events.filter((e) => e.kind !== 'backgroundProgress')

function sumKills(events: GameEvent[]): number {
  let total = 0
  for (const e of events) if (e.kind === 'backgroundProgress') for (const n of Object.values(e.kills)) total += n
  return total
}

describe('chunks (stage 4 Task 6, rule 3 to 5)', () => {
  it('a chunk never crosses a level up: exp 500 short at 1,000 an hour levels at 30 minutes exactly, then the build plan spends', () => {
    let state = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 50, jobLevel: 50, stats: { str: 40, agi: 20, dex: 20 }, gear: ['Blade_'] }).state
    state = play(state, data, { kind: 'setBuildPlan', characterId: 'c1', plan: { stats: [{ stat: 'luk', upTo: 99 }], skills: [] } })
    const next = data.expTable('Swordman', 'base')?.exp[49] as number
    state = change(state, 'c1', { baseExp: next - 500 })
    state = withRates(farmAt(state, data, 'prt_fild08'), { expPerHour: { c1: { base: 1_000, job: 0 } } })
    const { state: after, events } = advanceByRates(state, data, 'p1', 2 * HOUR)
    const ups = events.filter((e) => e.kind === 'levelUp')
    expect(ups).toEqual([{ kind: 'levelUp', atMs: 30 * MINUTE, characterId: 'c1', baseLevel: 51, jobLevel: 50, partyId: 'p1' }])
    const at = events.findIndex((e) => e.kind === 'levelUp')
    expect(events[at + 1]).toMatchObject({ kind: 'pointsSpent', atMs: 30 * MINUTE, characterId: 'c1' })
    expect(characterIn(after, 'c1').baseLevel).toBe(51)
    // The level up made the rates stale: measured again once the reuse window (10 minutes after that measurement) is over.
    expect(measureCount(after, 'p1')).toBe(1)
    expect(after.parties.p1?.background?.rates?.measuredAtMs).toBe(30 * MINUTE)
    // The clock is the caller's to move.
    expect(after.clockMs).toBe(state.clockMs)
  })

  it('10 potions used at 20 an hour: the trip to town starts after 30 minutes, not a millisecond before', () => {
    let state = addCharacter(debugGame(), data, { ...KNIGHT, carried: { Red_Potion: 10 } }).state
    state = play(state, data, { kind: 'setRestock', characterId: 'c1', rules: [{ itemId: RED_POTION, amount: 10 }] }, { kind: 'debugGiveZeny', amount: 100_000 })
    state = withRates(farmAt(state, data, 'prt_fild08'), { usedPerHour: { c1: { [RED_POTION]: 20 } } })
    const before = advance(state, data, 30 * MINUTE - 1, [])
    expect(isRateFighting(before.state.parties.p1!)).toBe(true)
    expect(characterIn(before.state, 'c1').carried[RED_POTION]).toBe(1)
    const at = advance(before.state, data, 1, [], { backgroundProgress: true })
    const activity = at.state.parties.p1?.activity
    if (activity?.kind !== 'travelling') throw new Error(`not travelling: ${activity?.kind}`)
    expect(activity.to).toBe('town')
    expect(activity.arriveAtMs - travelMs(activity.route)).toBe(30 * MINUTE)
    expect(characterIn(at.state, 'c1').carried[RED_POTION]).toBeUndefined()
    expect(at.events.filter((e) => e.kind === 'backgroundProgress')).toEqual([
      expect.objectContaining({ atMs: 30 * MINUTE, fromMs: 30 * MINUTE - 1, used: { c1: { [RED_POTION]: 1 } } })
    ])
    // It is served and comes back with its potions, and fights by rates again from its arrival.
    let back = at.state
    let served = false
    for (let n = 0; n < 30 && !(served && isRateFighting(back.parties.p1!)); n++) {
      const stepped = advance(back, data, MINUTE, [])
      served ||= stepped.events.some((e) => e.kind === 'restocked')
      back = stepped.state
    }
    expect(served).toBe(true)
    expect(isRateFighting(back.parties.p1!)).toBe(true)
    expect(characterIn(back, 'c1').carried[RED_POTION]).toBeGreaterThan(5)
  })

  it('a drop of chance 1 in 10,000 over 5,000 kills gives 0 or 1, and over 1,000 seeds half a card on average', () => {
    const card = data.mob(PORING)?.drops.find((line) => line.rate === 1)
    if (card === undefined) throw new Error('the Poring has no drop of rate 1')
    expect(data.item(card.itemId)?.type).toBe('Card')
    const base = withRates(addCharacter(debugGame(), data, KNIGHT).state, {}, 0)
    const placed = farmAt(base, data, 'prt_fild08')
    let total = 0
    for (let seed = 0; seed < 1_000; seed++) {
      const state = withRates(placed, { killsPerHour: { [PORING]: 5_000 } }, seed)
      const { state: after, events } = advanceByRates(state, data, 'p1', HOUR)
      expect(sumKills(events)).toBe(5_000)
      const got = after.account.storage.stacks[card.itemId] ?? 0
      expect(got === 0 || got === 1).toBe(true)
      // A card is rare: it is reported by a drop event.
      expect(events.filter((e) => e.kind === 'drop' && e.itemId === card.itemId).length).toBe(got)
      total += got
    }
    expect(total / 1_000).toBeGreaterThanOrEqual(0.4)
    expect(total / 1_000).toBeLessThanOrEqual(0.6)
  })

  it('common drops are exact over 5,000 kills: the whole part of kills × chance, one more at most; equipment becomes pieces', () => {
    const state = withRates(farmAt(addCharacter(debugGame(), data, KNIGHT).state, data, 'prt_fild08'), { killsPerHour: { [PORING]: 5_000 } })
    const { state: after, events } = advanceByRates(state, data, 'p1', HOUR)
    // Per item (an item may have more than one line): the whole parts exactly, at most one more per line.
    const expected = new Map<number, { whole: number; lines: number }>()
    for (const line of data.mob(PORING)?.drops ?? []) {
      const held = expected.get(line.itemId) ?? { whole: 0, lines: 0 }
      expected.set(line.itemId, { whole: held.whole + Math.floor((line.rate * 5_000) / 10_000), lines: held.lines + 1 })
    }
    let checked = 0
    for (const [id, { whole, lines }] of expected) {
      const type = data.item(id)?.type
      const got = type === 'Weapon' || type === 'Armor' ? Object.values(after.account.storage.pieces).filter((p) => p.itemId === id).length : (after.account.storage.stacks[id] ?? 0)
      expect(got).toBeGreaterThanOrEqual(whole)
      expect(got).toBeLessThanOrEqual(whole + lines)
      if (whole > 0) checked++
    }
    expect(checked).toBeGreaterThan(0)
    const progress = events.find((e) => e.kind === 'backgroundProgress')
    if (progress?.kind !== 'backgroundProgress') throw new Error('no progress')
    for (const pieceId of progress.pieces) expect(after.account.storage.pieces[pieceId]).toBeDefined()
  })

  it('a wipe in the sample is a wipe: the same rates apply again, so three in a row hold the party', () => {
    const { state, events } = advance(plannedNovice(data, 'in_sphinx4'), data, 2 * HOUR, [])
    expect(events.filter((e) => e.kind === 'partyWiped').map((e) => (e.kind === 'partyWiped' ? e.wipeStreak : 0))).toEqual([1, 2, 3])
    expect(events.filter((e) => e.kind === 'partyHeld')).toHaveLength(1)
    expect(state.parties.p1?.activity).toEqual({ kind: 'held', reason: 'wipes' })
    expect(measureCount(state, 'p1')).toBeGreaterThanOrEqual(1)
    // Every event of a background party is a summary event, in time order.
    for (let n = 1; n < events.length; n++) expect(events[n]!.atMs).toBeGreaterThanOrEqual(events[n - 1]!.atMs)
  })
})

describe('throwing rates away (contract A9 invalidateRates)', () => {
  /** A Knight fighting by rates on prt_fild08 for ten minutes: it has rates and an open chunk. */
  function running(): GameState {
    let state = addCharacter(debugGame(), data, { ...KNIGHT, gear: ['Blade_', 'Guard_'] }).state
    state = play(state, data, { kind: 'debugGiveItem', itemId: itemId(data, 'Knife') })
    return advance(farmAt(state, data, 'prt_fild08'), data, 10 * MINUTE, []).state
  }

  it('an equip command sets rates to null at once; the open chunk is closed into the carry', () => {
    const state = running()
    const bg = state.parties.p1?.background
    expect(bg?.rates).not.toBeNull()
    expect(bg?.chunk?.paidToMs).toBe(10 * MINUTE)
    const after = play(state, data, { kind: 'unequip', characterId: 'c1', slot: 'leftHand' })
    expect(after.parties.p1?.background?.rates).toBeNull()
    expect(after.parties.p1?.background?.chunk).toBeNull()
    expect(after.parties.p1?.background?.measures).toBe(bg?.measures)
    const equipped = play(running(), data, { kind: 'equip', characterId: 'c1', pieceId: pieceOf(state, data, 'Knife').id })
    expect(equipped.parties.p1?.background?.rates).toBeNull()
    // The next call measures again, from the moment of the command.
    const next = advance(equipped, data, 1, [])
    expect(next.state.parties.p1?.background?.rates?.measuredAtMs).toBe(10 * MINUTE)
    expect(measureCount(next.state, 'p1')).toBe((bg?.measures ?? 0) + 1)
  })

  it('a card slotted into a worn piece, a stat raised, a rule list, or new game rates throw them away; a command elsewhere does not', () => {
    const state = running()
    const shield = state.characters.c1?.equipment.leftHand as string
    const cardId = itemId(data, 'Thara_Frog_Card')
    const carded = play(state, data, { kind: 'debugGiveItem', itemId: cardId }, { kind: 'slotCard', pieceId: shield, cardItemId: cardId })
    expect(carded.parties.p1?.background?.rates).toBeNull()
    expect(play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [] }).parties.p1?.background?.rates).toBeNull()
    expect(play(state, data, { kind: 'setRates', expRate: 200, dropRate: 100 }).parties.p1?.background?.rates).toBeNull()
    expect(play(state, data, { kind: 'debugGiveZeny', amount: 5 }).parties.p1?.background?.rates).not.toBeNull()
    expect(play(state, data, { kind: 'debugGiveItem', itemId: cardId }).parties.p1?.background?.rates).not.toBeNull()
    expect(invalidateRates(state, 'p1').parties.p1?.background?.rates).toBeNull()
    expect(invalidateRates(state, 'nobody')).toBe(state)
  })
})

describe('watch: a party stops or starts being watched (told from the state alone)', () => {
  function inAFight(): GameState {
    let state = potionSwordman(data, 'pay_dun00', 40, 30, 4)
    // A few blows in, so that someone is hurt.
    for (let n = 0; n < 2_000; n++) {
      const enc = state.parties.p1?.encounter
      if (enc != null && enc.players[0] !== undefined && enc.players[0].hp < enc.players[0].maxHp) return state
      state = advance(state, data, 50).state
    }
    throw new Error('no fight with a blow taken')
  }

  it('a party in a fight that is not watched finishes THAT fight blow by blow, exactly as watched, then goes over to rates (review fix 3)', () => {
    const state = inAFight()
    // Watched: up to the end of the fight in progress.
    let watched = state
    while (watched.parties.p1?.encounter != null) watched = advance(watched, data, 100).state
    const endMs = watched.clockMs
    // Not watched: one call that ends inside the fight, then one up to the same moment.
    const inside = advance(state, data, 1, [])
    expect(inside.state.parties.p1?.encounter).not.toBeNull()
    expect(inside.state.parties.p1?.background).toBeUndefined()
    const unwatched = advance(inside.state, data, endMs - inside.state.clockMs, [])
    // The same fight outcome: the same exp, HP, deaths, wipe streak, and what was looted into the storage.
    expect(characterIn(unwatched.state, 'c1').baseExp).toBe(characterIn(watched, 'c1').baseExp)
    expect(characterIn(unwatched.state, 'c1').jobExp).toBe(characterIn(watched, 'c1').jobExp)
    expect(characterIn(unwatched.state, 'c1').hp).toBe(characterIn(watched, 'c1').hp)
    expect(unwatched.state.account.storage).toEqual(watched.account.storage)
    expect(unwatched.state.parties.p1?.wipeStreak).toBe(watched.parties.p1?.wipeStreak)
    // Only summary events, and from then on it fights by rates (or walks to town).
    for (const e of [...inside.events, ...unwatched.events]) expect(BACKGROUND_SUMMARY_KINDS.has(e.kind)).toBe(true)
    expect(unwatched.state.parties.p1?.encounter).toBeNull()
    expect(isRateFighting(unwatched.state.parties.p1!) || unwatched.state.parties.p1?.activity.kind === 'travelling').toBe(true)
  })

  it('a party fighting by rates that is watched again starts by searching for a monster; so does it with no watch list', () => {
    const background = advance(inAFight(), data, 5 * MINUTE, []).state
    expect(isRateFighting(background.parties.p1!)).toBe(true)
    const clock = background.clockMs
    for (const watch of [['p1'], undefined]) {
      const { state } = advance(background, data, 1, watch)
      expect(state.parties.p1?.activity).toEqual({ kind: 'fighting', nextEncounterAtMs: clock + searchMs(data, 'pay_dun00') })
      expect(state.parties.p1?.encounter).toBeNull()
      expect(state.parties.p1?.background).toMatchObject({ rates: null, chunk: null, unrolledKills: {} })
      // From there it is blow by blow: a fight begins.
      let watched = state
      for (let n = 0; n < 100 && watched.parties.p1?.encounter === null; n++) watched = advance(watched, data, 500, watch).state
      expect(watched.parties.p1?.encounter).not.toBeNull()
    }
  })

  it('a party travelling, being served or held is the same either way', () => {
    let state = addCharacter(debugGame(5), data, KNIGHT).state
    state = play(state, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    for (const ms of [5_000, MINUTE]) {
      const watched = advance(state, data, ms)
      const unwatched = advance(state, data, ms, [])
      expect(['restocking', 'travelling']).toContain(watched.state.parties.p1?.activity.kind)
      expect(unwatched.state.parties.p1?.activity).toEqual(watched.state.parties.p1?.activity)
      expect(unwatched.state.parties.p1?.location).toBe(watched.state.parties.p1?.location)
    }
  })

  it('a resting party that is not watched stands up and fights by rates', () => {
    let state = potionSwordman(data, 'pay_dun00', 40)
    let n = 0
    while (state.parties.p1?.activity.kind !== 'resting' && n++ < 20_000) state = advance(state, data, 250).state
    expect(state.parties.p1?.activity.kind).toBe('resting')
    const after = advance(state, data, 1, []).state
    expect(isRateFighting(after.parties.p1!)).toBe(true)
    // Its rest is not skipped (review fix 3): it is worked out to its end by the rest rule; the first chunk begins then.
    const activity = state.parties.p1?.activity
    if (activity?.kind !== 'resting') throw new Error('not resting')
    const chunk = after.parties.p1?.background?.chunk
    expect(chunk?.startMs).toBeGreaterThan(state.clockMs)
    expect((chunk?.startMs ?? 0) - activity.nextTickAtMs).toBeGreaterThanOrEqual(0)
    expect(((chunk?.startMs ?? 0) - activity.nextTickAtMs) % tuning.sitRegenTickMs).toBe(0)
    expect(characterIn(after, 'c1').hp).toBeGreaterThan(characterIn(state, 'c1').hp)
    // Frames during the rest keep the chunk and its rates (measured for the rest's end) as they are.
    let framed = after
    for (let n = 0; n < 60; n++) framed = advance(framed, data, 500, []).state
    expect(framed.parties.p1?.background?.measures).toBe(after.parties.p1?.background?.measures)
  })
})

describe('slicing (background/apply.ts states the guarantee)', () => {
  /** p1 a potion Swordman on pay_dun00 (trips), p2 a levelling Novice on prt_fild08, p3 a Knight on prt_fild08. */
  function three(seed = 2): GameState {
    let state = potionSwordman(data, 'pay_dun00', 40, 30, seed)
    state = play(state, data, { kind: 'createCharacter', name: 'Novice', gender: 'Male', hair: { style: 1, color: 1 }, startingStats: { str: 13, agi: 1, vit: 10, int: 1, dex: 3, luk: 1 }, buildPlan: 'swordman' })
    state = farmAt(state, data, 'prt_fild08', 'p2')
    state = addCharacter(state, data, KNIGHT).state
    return farmAt(state, data, 'prt_fild08', 'p3')
  }

  it('the very same state and events however the time is cut, a watched party included', () => {
    const start = three()
    const long = inSteps(start, 5 * HOUR, 75 * MINUTE, ['p3'])
    const quarter = inSteps(start, 5 * HOUR, 15 * MINUTE, ['p3'])
    const minute = inSteps(start, 5 * HOUR, MINUTE, ['p3'])
    expect(quarter.state).toEqual(long.state)
    expect(minute.state).toEqual(long.state)
    expect(withoutProgress(quarter.events)).toEqual(withoutProgress(long.events))
    expect(withoutProgress(minute.events)).toEqual(withoutProgress(long.events))
    expect(sumKills(minute.events)).toBe(sumKills(long.events))
    // The test means something: the Novice levelled (stale rates measured again), the Swordman went to town.
    expect(characterIn(long.state, 'c2').baseLevel).toBeGreaterThan(5)
    expect(measureCount(long.state, 'p2')).toBeGreaterThan(2)
    expect(long.events.some((e) => e.kind === 'restocked' && e.partyId === 'p1')).toBe(true)
    expect(long.events.some((e) => e.kind === 'attack')).toBe(true)
  })

  it('8 hours in one call, in 8 calls of an hour and in irregular calls: the very same state and summary events (review fix 5)', () => {
    const start = three(3)
    const once = advance(start, data, 8 * HOUR, [])
    const hourly = inSteps(start, 8 * HOUR, HOUR, [])
    expect(hourly.state).toEqual(once.state)
    expect(withoutProgress(hourly.events)).toEqual(once.events)
    let state = start
    const events: GameEvent[] = []
    for (let done = 0, n = 0; done < 8 * HOUR; n++) {
      const step = Math.min(8 * HOUR - done, [1, 997, 61_000, 3_599_999, 7][n % 5] as number)
      const stepped = advance(state, data, step, [])
      state = stepped.state
      events.push(...stepped.events)
      done += step
    }
    expect(state).toEqual(once.state)
    expect(events).toEqual(once.events)
    expect(measureCount(once.state, 'p2')).toBeGreaterThan(1)
  })
})

describe('composition with the exact-time steps of advance', () => {
  it('a job change, a boss respawn and a pet turning disloyal inside one background step: in time order, the clock exact, the same however cut', () => {
    // p1: a Knight fighting by rates, with a starving loyal Poring whose next tick takes it below loyal.
    let state = addCharacter(debugGame(6), data, KNIGHT).state
    state = farmAt(state, data, 'prt_fild08')
    state = withPet(state, 'c1', { id: 'pet1', mobId: PORING, intimacy: 912, hunger: 0, upkeepStopped: 'noFood' }, 25 * MINUTE)
    // c2: a Novice waiting for its job change, out of every party, ready at 40 minutes.
    state = addCharacter(state, data, { job: 'Novice', baseLevel: 10, jobLevel: 10 }).state
    const { p2: _gone, ...parties } = state.parties
    state = change({ ...state, parties }, 'c2', { partyId: null, skillPoints: 0, skills: { 1: 9 }, jobChange: { toJob: 'Swordman', readyAtMs: 40 * MINUTE } })
    // A boss back at 55 minutes.
    const [key, spawn] = [...bossSpawns(data).entries()][0] as [string, { map: string; mobId: number }]
    state = { ...state, bosses: { [key]: { map: spawn.map, mobId: spawn.mobId, respawnAtMs: 55 * MINUTE, lastKilledAtMs: 0, lastMvp: null, watched: false } } }

    const once = advance(state, data, 70 * MINUTE, [], { backgroundProgress: true })
    expect(once.state.clockMs).toBe(70 * MINUTE)
    const times = once.events.map((e) => e.atMs)
    expect([...times].sort((a, b) => a - b)).toEqual(times)
    expect(once.events).toContainEqual({ kind: 'jobChanged', atMs: 40 * MINUTE, characterId: 'c2', job: 'Swordman' })
    expect(once.events).toContainEqual({ kind: 'bossRespawned', atMs: 55 * MINUTE, key })
    expect(characterIn(once.state, 'c2').job).toBe('Swordman')
    // The pet's fall below loyal (at 25 minutes) changed the owner's numbers: the rates were measured again then.
    expect(once.state.account.pets?.pet1?.intimacy).toBeLessThan(910)
    expect(measureCount(once.state, 'p1')).toBeGreaterThanOrEqual(2)
    expect(once.state.parties.p1?.background?.rates?.measuredAtMs).toBeGreaterThanOrEqual(25 * MINUTE)

    for (const step of [MINUTE, 7 * MINUTE]) {
      const cut = inSteps(state, 70 * MINUTE, step, [])
      expect(cut.state).toEqual(once.state)
      expect(withoutProgress(cut.events)).toEqual(withoutProgress(once.events))
    }
  })
})

describe('Review Focus 5: two background parties need the same stored potions at the same moment', () => {
  function rivals(seed: number): GameState {
    let state = debugGame(seed)
    for (const name of ['First', 'Second']) {
      state = addCharacter(state, data, { ...KNIGHT, name }).state
    }
    state = play(
      state,
      data,
      { kind: 'setRestock', characterId: 'c1', rules: [{ itemId: RED_POTION, amount: 100 }] },
      { kind: 'setRestock', characterId: 'c2', rules: [{ itemId: RED_POTION, amount: 100 }] },
      { kind: 'debugGiveItem', itemId: RED_POTION, amount: 100 }
    )
    expect(state.account.zeny).toBe(0)
    return farmAt(farmAt(state, data, 'prt_fild08', 'p1'), data, 'prt_fild08', 'p2')
  }

  it('the lower party id is served first; nobody goes below zero; the other is held with restockFailed', () => {
    const outcome = (seed: number) => {
      const { state, events } = advance(rivals(seed), data, 30 * MINUTE, [])
      return {
        p1: characterIn(state, 'c1').carried[RED_POTION],
        p2: characterIn(state, 'c2').carried[RED_POTION] ?? 0,
        stored: state.account.storage.stacks[RED_POTION] ?? 0,
        zeny: state.account.zeny,
        p2Activity: state.parties.p2?.activity,
        failed: events.filter((e) => e.kind === 'restockFailed').map((e) => e.partyId),
        restocked: events.filter((e) => e.kind === 'restocked').map((e) => e.partyId)
      }
    }
    const first = outcome(1)
    expect(first).toEqual({ p1: 100, p2: 0, stored: 0, zeny: 0, p2Activity: { kind: 'held', reason: 'restockFailed' }, failed: ['p2'], restocked: ['p1', 'p2'] })
    // Another seed changes nothing in who wins.
    expect(outcome(9)).toEqual(first)
    expect(tuning.townServiceMs).toBeGreaterThan(0)
  })
})

describe('the progress tally counts what was really gained (review fix 8)', () => {
  /** Exp of one track gathered, levels counted. */
  const total = (state: GameState, id: string, kind: 'base' | 'job'): number => {
    const c = characterIn(state, id)
    const table = data.expTable(c.job, kind)?.exp ?? []
    let sum = kind === 'base' ? c.baseExp : c.jobExp
    for (let level = 1; level < (kind === 'base' ? c.baseLevel : c.jobLevel); level++) sum += table[level - 1] ?? 0
    return sum
  }
  const tallied = (events: GameEvent[], id: string): { base: number; job: number } => {
    const sum = { base: 0, job: 0 }
    for (const e of events) if (e.kind === 'backgroundProgress') {
      sum.base += e.exp[id]?.base ?? 0
      sum.job += e.exp[id]?.job ?? 0
    }
    return sum
  }

  // At the highest level the bar fills up to the reference's cap (character/exp.ts) and no further.
  for (const [name, baseLevel, jobLevel, baseExp, jobExp, base, job, expected] of [
    ['a level 99 member stops at the base cap', 99, 30, MAX_LEVEL_BASE_EXP - 1_000, 0, 50_000, 5_000, { base: 1_000, job: 5_000 }],
    ['a member at its highest job level stops at the job cap', 60, 50, 0, MAX_LEVEL_JOB_EXP - 1_000, 50_000, 5_000, { base: 50_000, job: 1_000 }],
    ['a loss stops at an empty bar', 60, 30, 1_000, 0, -5_000_000, 0, { base: -1_000, job: 0 }]
  ] as const) {
    it(`${name}: the summary equals the change in the character's exp`, () => {
      let state = addCharacter(debugGame(), data, { ...KNIGHT, baseLevel, jobLevel }).state
      state = change(state, 'c1', { baseExp, jobExp })
      state = withRates(farmAt(state, data, 'prt_fild08'), { expPerHour: { c1: { base, job } } })
      const { state: after, events } = advanceByRates(state, data, 'p1', HOUR)
      const sum = tallied(events, 'c1')
      expect(sum).toEqual({ base: total(after, 'c1', 'base') - total(state, 'c1', 'base'), job: total(after, 'c1', 'job') - total(state, 'c1', 'job') })
      expect(sum).toEqual(expected)
    })
  }
})

describe('advanceByRates', () => {
  it('leaves the state given alone, moves no clock and touches no other party', () => {
    let state = potionSwordman(data, 'pay_dun00', 40)
    state = play(state, data, { kind: 'createCharacter', name: 'Other', gender: 'Male', hair: { style: 1, color: 1 } })
    const text = JSON.stringify(state)
    const { state: after } = advanceByRates(state, data, 'p1', HOUR)
    expect(JSON.stringify(state)).toBe(text)
    expect(after.clockMs).toBe(state.clockMs)
    expect(after.rngState).toBe(state.rngState)
    expect(after.parties.p2).toBe(state.parties.p2)
    expect(advanceByRates(state, data, 'p1', HOUR).state).toEqual(after)
    expect(advanceByRates(state, data, 'nobody', HOUR).state).toBe(state)
    expect(advanceByRates(state, data, 'p1', 0).state).toBe(state)
  })

  it('reports only summary events, and what it paid adds up', () => {
    const start = potionSwordman(data, 'pay_dun00', 40)
    const { state, events } = advanceByRates(start, data, 'p1', 2 * HOUR)
    const kinds = new Set(events.map((e) => e.kind))
    for (const kind of kinds) expect(['levelUp', 'pointsSpent', 'partyWiped', 'partyHeld', 'restocked', 'restockFailed', 'drop', 'backgroundProgress']).toContain(kind)
    let used = 0
    for (const e of events) if (e.kind === 'backgroundProgress') used += e.used.c1?.[RED_POTION] ?? 0
    const bought = events.reduce((n, e) => n + (e.kind === 'restocked' ? e.bought.reduce((m, line) => m + line.fromShop + line.fromStorage, 0) : 0), 0)
    expect((start.characters.c1?.carried[RED_POTION] ?? 0) - used + bought).toBe(characterIn(state, 'c1').carried[RED_POTION] ?? 0)
    expect(state.account.zeny).toBeGreaterThanOrEqual(0)
    expect(applyCommand(state, data, { kind: 'setDebug', on: true }).error).toBeNull()
  })
})
