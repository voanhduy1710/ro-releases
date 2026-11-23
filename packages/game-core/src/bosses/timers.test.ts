import type { Spawn } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { openDraft } from '../engine/draft.ts'
import { createNewGame } from '../engine/new-game.ts'
import { KNIGHT, addCharacter, debugGame, farmAt } from '../engine/test-kit.ts'
import type { GameEvent } from '../fight/events.ts'
import { createRng } from '../rng.ts'
import type { GameState } from '../state/types.ts'
import {
  bossIsUp,
  bossSpawns,
  bossTimer,
  bossTimers,
  initBossTimers,
  markBossKilled,
  nextBossRespawnAt,
  rollRespawnMs
} from './timers.ts'
import { bossTimersProblem } from './timer-shape.ts'

const data = loadTestData()
const BAPHOMET = 'prt_maze03:1039'
const HOUR = 3_600_000

/** The state after Baphomet was killed at `atMs` (the clock moved there first), rolled from the state's own rng. */
function killedAt(state: GameState, atMs: number, key = BAPHOMET): GameState {
  const at = atMs > state.clockMs ? advance(state, data, atMs - state.clockMs).state : state
  const draft = openDraft(at)
  const rng = createRng(at.rngState)
  if (markBossKilled(draft, data, rng, key, null, atMs) === null) throw new Error(`${key} could not be killed`)
  draft.state.rngState = rng.state()
  return draft.state
}

describe('initBossTimers', () => {
  it('has one timer for each of the 45 fixed spawns of the 36 MVPs, all alive, keys unique', () => {
    const all: Spawn[] = data.maps().flatMap((map) => [...data.spawnsOn(map.name)])
    const flagged = all.filter((spawn) => spawn.boss)
    // 46 spawns carry the boss flag; one is Beelzebub's fly form (1873, not an MVP: it becomes 1874 by its own skill).
    expect(flagged).toHaveLength(46)
    expect(flagged.filter((spawn) => data.mob(spawn.mobId)?.isMvp !== true).map((spawn) => `${spawn.map}:${spawn.mobId}`)).toEqual(['abbey03:1873'])
    const mvpSpawns = flagged.filter((spawn) => data.mob(spawn.mobId)?.isMvp === true)
    expect(new Set(mvpSpawns.map((spawn) => `${spawn.map}:${spawn.mobId}`)).size).toBe(mvpSpawns.length)
    // No MVP spawns anywhere without the boss flag, so no MVP can appear in an ordinary fight.
    expect(all.filter((spawn) => !spawn.boss && data.mob(spawn.mobId)?.isMvp === true)).toEqual([])

    const timers = initBossTimers(data)
    expect(Object.keys(timers)).toHaveLength(45)
    expect(new Set(Object.values(timers).map((timer) => timer.mobId)).size).toBe(36)
    expect(Object.values(timers).every((timer) => timer.respawnAtMs === null && timer.lastKilledAtMs === null && timer.lastMvp === null && !timer.watched)).toBe(true)
    expect(timers[BAPHOMET]).toEqual({ map: 'prt_maze03', mobId: 1039, respawnAtMs: null, lastKilledAtMs: null, lastMvp: null, watched: false })
    expect(timers['abbey03:1873']).toBeUndefined()
  })

  it('pins the respawn ranges of the data: 60 to 1,440 minutes, plus a variance of 10 or 60 minutes', () => {
    const spawns = [...bossSpawns(data).values()]
    expect(Math.min(...spawns.map((spawn) => spawn.respawnMs))).toBe(3_600_000)
    expect(Math.max(...spawns.map((spawn) => spawn.respawnMs))).toBe(86_400_000)
    expect([...new Set(spawns.map((spawn) => spawn.respawnVarianceMs))].sort((a, b) => a - b)).toEqual([600_000, 3_600_000])
    expect(spawns.every((spawn) => spawn.count === 1)).toBe(true)
  })

  it('a new game stores no timer and reads every boss as alive and never killed', () => {
    const game = createNewGame(1)
    expect(game.bosses).toEqual({})
    expect(bossTimer(game, data, BAPHOMET)).toEqual(initBossTimers(data)[BAPHOMET])
    expect(bossTimer(game, data, 'prt_fild08:1002')).toBeUndefined()
    expect(bossTimers(game, data)).toEqual(initBossTimers(data))
  })
})

describe('respawn roll (mob.cpp:1071-1073)', () => {
  const baphomet = bossSpawns(data).get(BAPHOMET) as Spawn

  it('Baphomet: 120 minutes plus up to 10 in the data', () => {
    expect(baphomet.respawnMs).toBe(7_200_000)
    expect(baphomet.respawnVarianceMs).toBe(600_000)
  })

  it('killing Baphomet at clock 1,000 sets its respawn between 7,201,000 and 7,800,999', () => {
    const state = killedAt(createNewGame(7), 1000)
    const timer = state.bosses[BAPHOMET]
    expect(timer?.lastKilledAtMs).toBe(1000)
    expect(timer?.respawnAtMs).toBeGreaterThanOrEqual(7_201_000)
    expect(timer?.respawnAtMs).toBeLessThanOrEqual(7_800_999)
    expect(Number.isInteger(timer?.respawnAtMs)).toBe(true)
    expect(bossIsUp(timer!, 1000)).toBe(false)
    expect(bossIsUp(timer!, timer!.respawnAtMs! - 1)).toBe(false)
    expect(bossIsUp(timer!, timer!.respawnAtMs!)).toBe(true)
  })

  it('10,000 seeded kills stay inside the range and reach both ends', () => {
    const rng = createRng(12345)
    let low = Infinity
    let high = -Infinity
    for (let n = 0; n < 10_000; n++) {
      const at = 1000 + rollRespawnMs(baphomet, rng)
      low = Math.min(low, at)
      high = Math.max(high, at)
    }
    expect(low).toBeGreaterThanOrEqual(7_201_000)
    expect(high).toBeLessThanOrEqual(7_800_999)
    expect(low).toBeLessThan(7_201_000 + 1_000)
    expect(high).toBeGreaterThan(7_800_999 - 1_000)
  })

  it('a variance of 0 rolls nothing, and no respawn is sooner than one second (mob.cpp:1092)', () => {
    const rng = createRng(5)
    const before = rng.state()
    expect(rollRespawnMs({ ...baphomet, respawnVarianceMs: 0 }, rng)).toBe(7_200_000)
    expect(rng.state()).toBe(before)
    expect(rollRespawnMs({ ...baphomet, respawnMs: 0, respawnVarianceMs: 0 }, rng)).toBe(1000)
  })

  it('a dead boss cannot be killed again, and a key that is no boss spawn is refused, both without a roll', () => {
    const state = killedAt(createNewGame(7), 1000)
    const draft = openDraft(state)
    const rng = createRng(1)
    const before = rng.state()
    expect(markBossKilled(draft, data, rng, BAPHOMET, null, 2000)).toBeNull()
    expect(markBossKilled(draft, data, rng, 'prt_fild08:1002', null, 2000)).toBeNull()
    expect(rng.state()).toBe(before)
    expect(draft.state).toEqual(state)
  })

  it('a kill between whole milliseconds (a fight step) is stored at the next whole one, so the save check passes', () => {
    const draft = openDraft(createNewGame(7))
    const timer = markBossKilled(draft, data, createRng(1), BAPHOMET, null, 1000.4)
    expect(timer?.lastKilledAtMs).toBe(1001)
    expect(Number.isSafeInteger(timer?.respawnAtMs)).toBe(true)
    expect(bossTimersProblem(draft.state.bosses)).toBeNull()
  })
})

/** `advance` in steps of `stepMs` up to `totalMs`, with every event. */
function advanceInSteps(state: GameState, totalMs: number, stepMs: number, watch?: string[]): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  for (let done = 0; done < totalMs; done += stepMs) {
    const stepped = advance(state, data, Math.min(stepMs, totalMs - done), watch)
    state = stepped.state
    events.push(...stepped.events)
  }
  return { state, events }
}

describe('respawn during a long absence (Review Focus 2, without hunts)', () => {
  it('80 hours after a kill: exactly one bossRespawned at the timer, the same in one step or in one-minute steps', () => {
    const killed = killedAt(createNewGame(3), 1000)
    const due = killed.bosses[BAPHOMET]?.respawnAtMs as number

    const once = advance(killed, data, 80 * HOUR)
    const respawns = once.events.filter((event) => event.kind === 'bossRespawned')
    expect(respawns).toEqual([{ kind: 'bossRespawned', atMs: due, key: BAPHOMET }])
    expect(once.state.bosses[BAPHOMET]).toEqual({ ...killed.bosses[BAPHOMET], respawnAtMs: null })
    expect(once.state.clockMs).toBe(1000 + 80 * HOUR)

    const sliced = advanceInSteps(killed, 80 * HOUR, 60_000)
    expect(sliced.state).toEqual(once.state)
    expect(sliced.events).toEqual(once.events)

    // Just before the moment it is still dead; at the moment it is back.
    const before = advance(killed, data, due - 1 - killed.clockMs)
    expect(before.events).toEqual([])
    expect(bossIsUp(before.state.bosses[BAPHOMET]!, before.state.clockMs)).toBe(false)
    const at = advance(before.state, data, 1)
    expect(at.events).toEqual([{ kind: 'bossRespawned', atMs: due, key: BAPHOMET }])
    expect(at.state.bosses[BAPHOMET]?.respawnAtMs).toBeNull()
  })

  it('with a party farming another map meanwhile: state and events do not depend on the slicing, in time order', () => {
    let state = debugGame(11)
    state = addCharacter(state, data, KNIGHT).state
    state = farmAt(state, data, 'prt_fild08')
    state = killedAt(state, 1000)
    const due = state.bosses[BAPHOMET]?.respawnAtMs as number
    const span = 3 * HOUR

    const once = advance(state, data, span)
    const sliced = advanceInSteps(state, span, 60_000)
    expect(sliced.state).toEqual(once.state)
    expect(sliced.events).toEqual(once.events)

    const respawns = once.events.filter((event) => event.kind === 'bossRespawned')
    expect(respawns).toEqual([{ kind: 'bossRespawned', atMs: due, key: BAPHOMET }])
    expect(once.events.filter((event) => event.kind === 'encounterEnd').length).toBeGreaterThan(100)
    for (let n = 1; n < once.events.length; n++) {
      expect(once.events[n]!.atMs).toBeGreaterThanOrEqual(once.events[n - 1]!.atMs)
    }
    // The boss's events sit among the party's: something of the party happened before and after it.
    const index = once.events.findIndex((event) => event.kind === 'bossRespawned')
    expect(index).toBeGreaterThan(0)
    expect(index).toBeLessThan(once.events.length - 1)

    // A watched list without the party (stage 4 Task 6: the party is advanced by measured rates and reports only
    // summary events) still reports the respawn at its moment, among the party's events in time order.
    const quiet = advance(state, data, span, [])
    expect(quiet.events.filter((event) => event.kind === 'bossRespawned')).toEqual(respawns)
    expect(quiet.events.every((event) => event.kind === 'bossRespawned' || ('partyId' in event && event.partyId === 'p1') || 'characterId' in event)).toBe(true)
    for (let n = 1; n < quiet.events.length; n++) expect(quiet.events[n]!.atMs).toBeGreaterThanOrEqual(quiet.events[n - 1]!.atMs)
    expect(quiet.state.bosses).toEqual(once.state.bosses)
    expect(quiet.state.clockMs).toBe(once.state.clockMs)
    expect(quiet.state.parties.p1?.background?.measures).toBeGreaterThan(0)
  })

  it('80 hours of a party farming another map: one bossRespawned, the same state in one step or in ten-minute steps', () => {
    let state = debugGame(12)
    state = addCharacter(state, data, KNIGHT).state
    state = farmAt(state, data, 'prt_fild08')
    state = killedAt(state, 1000)
    const due = state.bosses[BAPHOMET]?.respawnAtMs as number

    // `watch: []`: 80 hours of blows are not kept; since stage 4 Task 6 the party is advanced by measured rates and
    // reports only summary events. The whole state and every event are the same in one step or in ten-minute steps.
    const once = advance(state, data, 80 * HOUR, [])
    const sliced = advanceInSteps(state, 80 * HOUR, 600_000, [])
    const respawned = (events: GameEvent[]): GameEvent[] => events.filter((event) => event.kind === 'bossRespawned')
    expect(respawned(once.events)).toEqual([{ kind: 'bossRespawned', atMs: due, key: BAPHOMET }])
    expect(sliced.state).toEqual(once.state)
    expect(sliced.events).toEqual(once.events)
    expect(advanceInSteps(state, 80 * HOUR, 80 * 60_000, []).state).toEqual(once.state)
    expect(once.state.bosses[BAPHOMET]?.respawnAtMs).toBeNull()
    // The party really farmed all along.
    expect(once.state.characters.c1).not.toEqual(state.characters.c1)
    expect(once.state.account.storage).not.toEqual(state.account.storage)
  })

  it('80 hours of a farming party with every event collected in ONE step does not overflow the call stack', () => {
    let state = debugGame(12)
    state = addCharacter(state, data, KNIGHT).state
    state = farmAt(state, data, 'prt_fild08')
    state = killedAt(state, 1000)
    const stepped = advance(state, data, 80 * HOUR)
    expect(stepped.events.filter((e) => e.kind === 'bossRespawned')).toHaveLength(1)
    expect(stepped.events.length).toBeGreaterThan(100_000)
  }, 300_000)

  it('stored timers of keys that are no boss spawn are never due and never announced', () => {
    const base = debugGame(12)
    const bosses = {
      'prt_fild08:1002': { map: 'prt_fild08', mobId: 1002, respawnAtMs: 5000, lastKilledAtMs: 1, lastMvp: null, watched: false },
      'abbey03:1873': { map: 'abbey03', mobId: 1873, respawnAtMs: 6000, lastKilledAtMs: 1, lastMvp: null, watched: false }
    }
    const state: GameState = { ...base, bosses }
    expect(nextBossRespawnAt(state, data, 10 * HOUR)).toBeNull()
    const stepped = advance(state, data, 10 * HOUR)
    expect(stepped.events.filter((e) => e.kind === 'bossRespawned')).toEqual([])
    expect(stepped.state.bosses).toEqual(bosses)
  })

  it('two bosses due in one step come back in time order', () => {
    let state = killedAt(createNewGame(4), 1000)
    state = killedAt(state, 2000, 'prt_sewb4:1086')
    const first = advance(state, data, 30 * HOUR)
    const respawns = first.events.filter((event) => event.kind === 'bossRespawned')
    expect(respawns).toHaveLength(2)
    expect(respawns[0]!.atMs).toBeLessThanOrEqual(respawns[1]!.atMs)
    expect(Object.values(first.state.bosses).every((timer) => timer.respawnAtMs === null)).toBe(true)
  })

  it('a fractional respawn time is due at the next whole millisecond; a value that is no number never comes, and nothing hangs', () => {
    const base = createNewGame(1)
    const timer = { ...initBossTimers(data)[BAPHOMET]!, respawnAtMs: 5000.25 }
    const fractional: GameState = { ...base, bosses: { [BAPHOMET]: timer } }
    expect(nextBossRespawnAt(fractional, data, 10_000)).toBe(5001)
    const stepped = advance(fractional, data, 10_000)
    expect(stepped.events).toEqual([{ kind: 'bossRespawned', atMs: 5001, key: BAPHOMET }])

    const broken: GameState = { ...base, bosses: { [BAPHOMET]: { ...timer, respawnAtMs: Number.NaN } } }
    const after = advance(broken, data, 10 * HOUR)
    expect(after.events).toEqual([])
    expect(after.state.clockMs).toBe(10 * HOUR)

    // Already overdue (a hand-edited save): back at once, at the clock the step starts from.
    const overdue: GameState = { ...base, clockMs: 9000, bosses: { [BAPHOMET]: { ...timer, respawnAtMs: 100 } } }
    expect(advance(overdue, data, 1).events).toEqual([{ kind: 'bossRespawned', atMs: 9000, key: BAPHOMET }])
  })
})

describe('watchBoss', () => {
  it('marks a timer as watched and back, keeping no entry for an untouched boss', () => {
    const game = createNewGame(1)
    const watched = applyCommand(game, data, { kind: 'watchBoss', key: BAPHOMET, watched: true })
    expect(watched.error).toBeNull()
    expect(watched.state.bosses[BAPHOMET]?.watched).toBe(true)
    const unwatched = applyCommand(watched.state, data, { kind: 'watchBoss', key: BAPHOMET, watched: false })
    expect(unwatched.state.bosses).toEqual({})
    expect(applyCommand(game, data, { kind: 'watchBoss', key: BAPHOMET, watched: false }).state).toBe(game)
  })

  it('keeps the timer of a killed boss when unwatched', () => {
    const killed = killedAt(createNewGame(2), 1000)
    const watched = applyCommand(killed, data, { kind: 'watchBoss', key: BAPHOMET, watched: true }).state
    const unwatched = applyCommand(watched, data, { kind: 'watchBoss', key: BAPHOMET, watched: false }).state
    expect(unwatched.bosses[BAPHOMET]).toEqual(killed.bosses[BAPHOMET])
  })

  it('refuses an unknown key and a watched flag that is not a boolean', () => {
    const game = createNewGame(1)
    const unknown = applyCommand(game, data, { kind: 'watchBoss', key: 'prt_fild08:1002', watched: true })
    expect(unknown.error?.kind).toBe('unknownBoss')
    expect(unknown.state).toBe(game)
    const bad = applyCommand(game, data, { kind: 'watchBoss', key: BAPHOMET, watched: 'yes' } as never)
    expect(bad.error).toMatchObject({ kind: 'invalidInput', field: 'watched' })
  })
})
