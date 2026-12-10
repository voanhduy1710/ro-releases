import { describe, expect, it } from 'vitest'
import { catchUp } from '../background/catch-up.ts'
import { isRateFighting, withoutRates } from '../background/rates.ts'
import { potionSwordman } from '../background/test-kit.ts'
import { inFightByRates } from '../account/party-admin.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import type { Command } from '../engine/command-types.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, characterIn, debugGame, farmAt, play, skillId } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import type { GameEvent } from '../fight/events.ts'
import { deepFreeze, itemId } from '../fight/test-kit.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import type { Character, GameState, JobChange } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { finishJobChanges } from './job-change.ts'

/**
 * Owner 2026-12-11: a character keeps its party through a job change. It leaves the fight while it waits and is put
 * back in the same party (wherever that party is) when the wait ends; if the party is gone or full it stays out.
 * Rejoining a fighting party is not a loss (owner rule 2026-11-30).
 */

const data = loadTestData()
const HOUR = 3_600_000
const KNIGHT_WAIT = 4 * HOUR

const KNIGHT_ITEMS: [string, number][] = [
  ["Elder_Pixie's_Beard", 5],
  ['Wing_Of_Red_Bat', 5],
  ['Orcish_Voucher', 5],
  ['Moth_Dust', 5],
  ['Reptile_Tongue', 5],
  ["Wild_Boar's_Mane", 5]
]

const SPENT_SWORDMAN: Record<string, number> = { NV_BASIC: 9, SM_BASH: 10, SM_PROVOKE: 10, SM_MAGNUM: 10, SM_ENDURE: 10, SM_RECOVERY: 9 }

function change(state: GameState, id: string, changes: Partial<Character>): GameState {
  return { ...state, characters: { ...state.characters, [id]: { ...characterIn(state, id), ...changes } } }
}

function withCharacterOf(state: GameState, build: Build): { state: GameState; id: string } {
  const { skills: _set, ...rest } = build
  const made = addCharacter(state, data, rest)
  const skills: Character['skills'] = { ...characterIn(made.state, made.id).skills }
  for (const [name, level] of Object.entries(build.skills ?? {})) skills[skillId(data, name)] = level
  return { state: change(made.state, made.id, { skillPoints: 0, skills }), id: made.id }
}

function expectConsistent(state: GameState): void {
  for (const c of Object.values(state.characters)) if (c.partyId !== null) expect(state.parties[c.partyId]?.members).toContain(c.id)
  for (const p of Object.values(state.parties)) for (const id of p.members) expect(state.characters[id]?.partyId).toBe(p.id)
}

/** c1, a Swordman ready for Knight (items in storage), and c2, a level 50 Swordman, both in party p1 in town. */
function twoInP1(): GameState {
  let state = withCharacterOf(debugGame(), { job: 'Swordman', baseLevel: 50, jobLevel: 40, skills: SPENT_SWORDMAN }).state
  state = play(state, data, ...KNIGHT_ITEMS.map(([name, amount]): Command => ({ kind: 'debugGiveItem', itemId: itemId(data, name), amount })))
  const made = withCharacterOf(state, { name: 'Stay', job: 'Swordman', baseLevel: 50, jobLevel: 40, skills: SPENT_SWORDMAN })
  return play(made.state, data, { kind: 'assignToParty', characterId: made.id, partyId: 'p1' })
}

/** twoInP1 with c1's Knight change started: c1 out of p1, which c2 keeps. */
function c1Waiting(): GameState {
  const started = applyCommand(twoInP1(), data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' })
  expect(started.error).toBeNull()
  return started.state
}

const jobEvents = (events: readonly GameEvent[]): GameEvent[] => events.filter((e) => e.kind.startsWith('jobChange') || e.kind === 'jobChanged')

describe('a job change keeps the party (owner 2026-12-11)', () => {
  it('remembers the party at the start and puts the new Knight back in it, HP and SP full, when the wait ends', () => {
    const waiting = c1Waiting()
    const readyAtMs = waiting.clockMs + KNIGHT_WAIT
    expect(characterIn(waiting, 'c1')).toMatchObject({ partyId: null, jobChange: { toJob: 'Knight', readyAtMs, partyId: 'p1' } })
    expect(waiting.parties.p1?.members).toEqual(['c2'])

    const { state, events } = advance(waiting, data, KNIGHT_WAIT + 1_000)
    expect(jobEvents(events)).toEqual([
      { kind: 'jobChanged', atMs: readyAtMs, characterId: 'c1', job: 'Knight' },
      { kind: 'jobChangeRejoined', atMs: readyAtMs, characterId: 'c1', partyId: 'p1' }
    ])
    const knight = characterIn(state, 'c1')
    expect(knight).toMatchObject({ job: 'Knight', partyId: 'p1', jobChange: null })
    const fighter = playerFighter(knight, state, data)
    expect([knight.hp, knight.sp]).toEqual([fighter.maxHp, fighter.maxSp])
    expect(state.parties.p1?.members).toEqual(['c2', 'c1'])
    expectConsistent(state)
  })

  it('follows the party to the map it was sent to meanwhile', () => {
    const waiting = play(c1Waiting(), data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    const sentTo = waiting.parties.p1!
    expect(sentTo.targetMap).toBe('prt_fild08')
    const { state } = advance(waiting, data, KNIGHT_WAIT + 1_000)
    expect(characterIn(state, 'c1').partyId).toBe('p1')
    expect(state.parties.p1).toMatchObject({ targetMap: 'prt_fild08', members: ['c2', 'c1'] })
    expectConsistent(state)
  })

  it('stays in no party when the party was disbanded meanwhile', () => {
    const waiting = play(c1Waiting(), data, { kind: 'disbandParty', partyId: 'p1' })
    const readyAtMs = characterIn(waiting, 'c1').jobChange!.readyAtMs
    const { state, events } = advance(waiting, data, KNIGHT_WAIT + 1_000)
    expect(jobEvents(events)).toEqual([
      { kind: 'jobChanged', atMs: readyAtMs, characterId: 'c1', job: 'Knight' },
      { kind: 'jobChangeNotRejoined', atMs: readyAtMs, characterId: 'c1', partyId: 'p1', reason: 'gone' }
    ])
    expect(characterIn(state, 'c1')).toMatchObject({ job: 'Knight', partyId: null })
    expect(state.parties.p1).toBeUndefined()
    expectConsistent(state)
  })

  it('stays in no party when others filled the party meanwhile (the place is not kept)', () => {
    let waiting = c1Waiting()
    waiting = { ...waiting, account: { ...waiting.account, slots: tuning.maxPartyMembers + 2 } }
    while (waiting.parties.p1!.members.length < tuning.maxPartyMembers) {
      const id = `c${waiting.nextIds.character}`
      waiting = play(
        waiting,
        data,
        { kind: 'createCharacter', name: `Filler${id}`, gender: 'Male', hair: { style: 1, color: 1 } },
        { kind: 'assignToParty', characterId: id, partyId: 'p1' }
      )
    }
    const readyAtMs = characterIn(waiting, 'c1').jobChange!.readyAtMs
    const { state, events } = advance(waiting, data, KNIGHT_WAIT + 1_000)
    expect(jobEvents(events)).toEqual([
      { kind: 'jobChanged', atMs: readyAtMs, characterId: 'c1', job: 'Knight' },
      { kind: 'jobChangeNotRejoined', atMs: readyAtMs, characterId: 'c1', partyId: 'p1', reason: 'full' }
    ])
    expect(characterIn(state, 'c1')).toMatchObject({ job: 'Knight', partyId: null })
    expect(state.parties.p1!.members).toHaveLength(tuning.maxPartyMembers)
    expect(state.parties.p1!.members).not.toContain('c1')
    expectConsistent(state)
  })

  it('a change dropped as invalid also goes back to its party', () => {
    const started = c1Waiting()
    const change1 = characterIn(started, 'c1').jobChange!
    const waiting = change(started, 'c1', { jobChange: { ...change1, toJob: 'Wizard' } })
    const { state, events } = advance(waiting, data, KNIGHT_WAIT + 1_000)
    expect(jobEvents(events)).toEqual([
      { kind: 'jobChangeDropped', atMs: change1.readyAtMs, characterId: 'c1', toJob: 'Wizard' },
      { kind: 'jobChangeRejoined', atMs: change1.readyAtMs, characterId: 'c1', partyId: 'p1' }
    ])
    expect(characterIn(state, 'c1')).toMatchObject({ job: 'Swordman', partyId: 'p1', jobChange: null })
    expectConsistent(state)
  })

  it('a save from before (no partyId) loads and the character stays out as before', () => {
    const started = c1Waiting()
    const { partyId: _gone, ...old } = characterIn(started, 'c1').jobChange as JobChange
    const loaded = parseSave(serializeSave(change(started, 'c1', { jobChange: old })))
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(characterIn(loaded.state, 'c1').jobChange).toEqual(old)
    const { state, events } = advance(loaded.state, data, KNIGHT_WAIT + 1_000)
    expect(jobEvents(events)).toEqual([{ kind: 'jobChanged', atMs: old.readyAtMs, characterId: 'c1', job: 'Knight' }])
    expect(characterIn(state, 'c1')).toMatchObject({ job: 'Knight', partyId: null })
    expect(state.parties.p1!.members).toEqual(['c2'])
    // A new save keeps the party to go back to.
    const kept = parseSave(serializeSave(started))
    if ('error' in kept) throw new Error(kept.detail)
    expect(characterIn(kept.state, 'c1').jobChange).toEqual(characterIn(started, 'c1').jobChange)
  })

  it('assigning the waiting character to no party forgets the return; joining a party is still refused', () => {
    const started = c1Waiting()
    const before = characterIn(started, 'c1').jobChange!
    const kept = applyCommand(deepFreeze(started), data, { kind: 'assignToParty', characterId: 'c1', partyId: null })
    expect(kept.error).toBeNull()
    expect(characterIn(kept.state, 'c1')).toMatchObject({ partyId: null })
    expect(characterIn(kept.state, 'c1').jobChange).toEqual({ toJob: before.toJob, readyAtMs: before.readyAtMs })
    expect(kept.state.parties).toBe(started.parties)
    // Nothing left to forget: no change.
    expect(applyCommand(kept.state, data, { kind: 'assignToParty', characterId: 'c1', partyId: null }).state).toBe(kept.state)
    expect(applyCommand(kept.state, data, { kind: 'assignToParty', characterId: 'c1', partyId: 'p1' }).error).toMatchObject({ kind: 'rule', rule: 'changingJob' })

    const { state, events } = advance(kept.state, data, KNIGHT_WAIT + 1_000)
    expect(jobEvents(events).map((e) => e.kind)).toEqual(['jobChanged'])
    expect(characterIn(state, 'c1')).toMatchObject({ job: 'Knight', partyId: null })
  })
})

/**
 * The same moment worked out two ways: the change finishing with its party remembered (`withParty`), and the change
 * finishing with none and the player joining it by `assignToParty` at once. The two must give the same state.
 */
function joinedByHand(withParty: GameState, characterId: string, partyId: string): GameState {
  const { partyId: _remembered, ...plain } = characterIn(withParty, characterId).jobChange as JobChange
  const finished = finishJobChanges(change(withParty, characterId, { jobChange: plain }), data, null)
  const joined = applyCommand(finished, data, { kind: 'assignToParty', characterId, partyId })
  expect(joined.error).toBeNull()
  return joined.state
}

describe('rejoining a party in a fight loses nothing (owner rule 2026-11-30)', () => {
  it('a live encounter runs on without the newcomer; nobody dies; the same as an assignToParty join', () => {
    let state = farmAt(c1Waiting(), data, 'prt_fild08')
    for (let n = 0; n < 400 && state.parties.p1!.encounter === null; n++) state = advance(state, data, 500, ['p1']).state
    expect(state.parties.p1!.encounter).not.toBeNull()
    // The wait ends now, in the middle of the fight.
    const due = change(state, 'c1', { jobChange: { ...characterIn(state, 'c1').jobChange!, readyAtMs: state.clockMs } })

    const finished = finishJobChanges(deepFreeze(due), data, [])
    expect(finished.parties.p1!.members).toEqual(['c2', 'c1'])
    expect(finished.parties.p1!.encounter).toEqual(due.parties.p1!.encounter)
    expect(finished.parties.p1!.encounter!.players.map((f) => f.id)).not.toContain('c1')
    expect(characterIn(finished, 'c2')).toBe(characterIn(due, 'c2'))
    expect(finished.parties.p1!.wipeStreak).toBe(0)
    expect(finished.rngState).toBe(due.rngState)
    expectConsistent(finished)

    expect(finished).toEqual(joinedByHand(due, 'c1', 'p1'))
    const stepped = advance(due, data, 60_000, ['p1'])
    expect(stepped.state).toEqual(advance(joinedByHand(due, 'c1', 'p1'), data, 60_000, ['p1']).state)
    expect(stepped.events.some((e) => e.kind === 'encounterEnd' && e.result === 'playersDead')).toBe(false)
  })

  it('a party fighting by rates, inside a fight: no loss, rates thrown away and measured again; the same as an assignToParty join', () => {
    // c1 a level 40 Swordman farming pay_dun00 nobody watches; c2 a Novice waiting to become a Swordman, from p1.
    let state = play(potionSwordman(data, 'pay_dun00', 40, 30, 7), data, { kind: 'createCharacter', name: 'Spare', gender: 'Male', hair: { style: 1, color: 1 } })
    state = play(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: null })
    state = advance(state, data, 30 * 60_000, []).state
    for (let n = 0; n < 200 && !(isRateFighting(state.parties.p1!) && inFightByRates(state.parties.p1!, state.clockMs)); n++) {
      state = advance(state, data, 1_000, []).state
    }
    expect(inFightByRates(state.parties.p1!, state.clockMs)).toBe(true)
    expect(state.parties.p1!.background!.rates).not.toBeNull()
    const due = change(state, 'c2', { jobChange: { toJob: 'Swordman', readyAtMs: state.clockMs, partyId: 'p1' } })

    const events: GameEvent[] = []
    const finished = finishJobChanges(deepFreeze(due), data, events)
    expect(jobEvents(events).map((e) => e.kind)).toEqual(['jobChanged', 'jobChangeRejoined'])
    expect(characterIn(finished, 'c1')).toBe(characterIn(due, 'c1'))
    expect(finished.parties.p1!).toMatchObject({ members: ['c1', 'c2'], location: due.parties.p1!.location, wipeStreak: due.parties.p1!.wipeStreak })
    const settled = withoutRates(due.parties.p1!).background!
    expect(finished.parties.p1!.background).toEqual(settled)
    expect(isRateFighting(finished.parties.p1!)).toBe(true)
    expect(finished).toEqual(joinedByHand(due, 'c2', 'p1'))

    const later = advance(due, data, 1_000, [])
    expect(later.state).toEqual(advance(joinedByHand(due, 'c2', 'p1'), data, 1_000, []).state)
    expect(later.state.parties.p1!.background!.measures).toBe(settled.measures + 1)
  })
})

describe('offline catch-up across the end of the wait', () => {
  it('rejoins at that moment and gives the same result in one step, in minute steps and through catchUp', () => {
    let state = play(potionSwordman(data, 'pay_dun00', 40, 30, 7), data, { kind: 'createCharacter', name: 'Spare', gender: 'Male', hair: { style: 1, color: 1 } })
    state = play(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: null })
    const readyAtMs = state.clockMs + 30 * 60_000 + 12_345
    state = change(state, 'c2', { jobChange: { toJob: 'Swordman', readyAtMs, partyId: 'p1' } })

    const whole = advance(state, data, HOUR, [])
    let sliced = state
    const slicedEvents: GameEvent[] = []
    for (let minute = 0; minute < 60; minute++) {
      const stepped = advance(sliced, data, 60_000, [])
      sliced = stepped.state
      slicedEvents.push(...stepped.events)
    }
    expect(sliced).toEqual(whole.state)
    expect(slicedEvents).toEqual(whole.events)
    expect(jobEvents(whole.events)).toEqual([
      { kind: 'jobChanged', atMs: readyAtMs, characterId: 'c2', job: 'Swordman' },
      { kind: 'jobChangeRejoined', atMs: readyAtMs, characterId: 'c2', partyId: 'p1' }
    ])
    expect(whole.state.parties.p1!.members).toEqual(['c1', 'c2'])
    expectConsistent(whole.state)

    const away = catchUp(state, data, HOUR)
    expect(away.state).toEqual(whole.state)
    expect(away.summary.jobChanges).toEqual([{ characterId: 'c2', job: 'Swordman', atMs: readyAtMs }])
  })
})
