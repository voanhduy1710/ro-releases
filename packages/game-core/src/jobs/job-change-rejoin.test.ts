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
import { searchMs } from '../world/crowding.ts'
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

/** c1 alone in p1 (renamed, no Kafra, a roam and a running boss queue set), a Swordman ready for Knight, farming prt_fild08. */
function soloOnField(): GameState {
  let state = withCharacterOf(debugGame(), { job: 'Swordman', baseLevel: 50, jobLevel: 40, skills: SPENT_SWORDMAN }).state
  state = play(state, data, ...KNIGHT_ITEMS.map(([name, amount]): Command => ({ kind: 'debugGiveItem', itemId: itemId(data, name), amount })))
  state = play(state, data, { kind: 'renameParty', partyId: 'p1', name: 'Lone' })
  state = farmAt(state, data, 'prt_fild08')
  const p1 = state.parties.p1!
  return {
    ...state,
    parties: {
      ...state.parties,
      p1: {
        ...p1,
        useKafra: false,
        wipeStreak: 1,
        roam: { maps: ['prt_fild08', 'prt_fild07'], mode: 'minutes', every: 30, index: 0, kills: 5, nextAtMs: state.clockMs + 60_000, active: true },
        bossQueue: { name: 'Q', entries: [{ key: 'prt_maze03:1159', repeats: 1 }], loop: false, index: 0, remaining: 1, returnMap: 'prt_fild08', active: true, waitUntilMs: state.clockMs + 5_000 }
      }
    }
  }
}

describe('a party the character was the only member of (fix round 1)', () => {
  it('is kept as settings in the change and made again under the same id on the same map when the wait ends', () => {
    const before = soloOnField()
    const started = applyCommand(before, data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' })
    expect(started.error).toBeNull()
    const waiting = started.state
    expect(waiting.parties.p1).toBeUndefined()
    const readyAtMs = waiting.clockMs + KNIGHT_WAIT
    expect(characterIn(waiting, 'c1').jobChange).toEqual({
      toJob: 'Knight',
      readyAtMs,
      partyId: 'p1',
      party: {
        id: 'p1',
        name: 'Lone',
        targetMap: 'prt_fild08',
        town: before.parties.p1!.town,
        location: 'prt_fild08',
        useKafra: false,
        roam: before.parties.p1!.roam,
        bossQueue: before.parties.p1!.bossQueue
      }
    })
    // The settings survive a save.
    const loaded = parseSave(serializeSave(waiting))
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(loaded.state).toEqual(waiting)

    const { state, events } = advance(loaded.state, data, KNIGHT_WAIT)
    expect(state.clockMs).toBe(readyAtMs)
    expect(jobEvents(events)).toEqual([
      { kind: 'jobChanged', atMs: readyAtMs, characterId: 'c1', job: 'Knight' },
      { kind: 'jobChangeRejoined', atMs: readyAtMs, characterId: 'c1', partyId: 'p1' }
    ])
    expect(characterIn(state, 'c1')).toMatchObject({ job: 'Knight', partyId: 'p1', jobChange: null })
    // Straight onto its map, looking for monsters: no trip, no Kafra fee; no fight, rates, hunt or streak kept.
    expect(state.parties.p1).toEqual({
      id: 'p1',
      name: 'Lone',
      members: ['c1'],
      targetMap: 'prt_fild08',
      town: before.parties.p1!.town,
      location: 'prt_fild08',
      activity: { kind: 'fighting', nextEncounterAtMs: readyAtMs + searchMs(data, 'prt_fild08') },
      encounter: null,
      wipeStreak: 0,
      useKafra: false,
      roam: { ...before.parties.p1!.roam!, kills: 0, nextAtMs: readyAtMs + 30 * 60_000 },
      bossQueue: { name: 'Q', entries: [{ key: 'prt_maze03:1159', repeats: 1 }], loop: false, index: 0, remaining: 1, returnMap: 'prt_fild08', active: false }
    })
    expect(state.account.zeny).toBe(waiting.account.zeny)
    expect(state.nextIds.party).toBe(waiting.nextIds.party)
    expectConsistent(state)
    // And it fights there afterwards.
    const later = advance(state, data, 10 * 60_000, ['p1'])
    expect(later.events.some((e) => e.kind === 'encounterStart' || e.kind === 'encounterEnd')).toBe(true)
  })

  it('gives the same result in one step, in minute steps and through catchUp, nobody watching', () => {
    const started = applyCommand(soloOnField(), data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' })
    expect(started.error).toBeNull()
    const state = started.state
    const span = KNIGHT_WAIT + 30 * 60_000 + 7

    const whole = advance(state, data, span, [])
    let sliced = state
    const slicedEvents: GameEvent[] = []
    for (let at = 0; at < span; at += 60_000) {
      const stepped = advance(sliced, data, Math.min(60_000, span - at), [])
      sliced = stepped.state
      slicedEvents.push(...stepped.events)
    }
    expect(sliced).toEqual(whole.state)
    expect(slicedEvents).toEqual(whole.events)
    expect(jobEvents(whole.events).map((e) => e.kind)).toEqual(['jobChanged', 'jobChangeRejoined'])
    expect(whole.state.parties.p1!.members).toEqual(['c1'])
    // It farmed after coming back (its roam keeps it blow by blow): the new Knight earned job exp.
    expect(characterIn(whole.state, 'c1')).toMatchObject({ job: 'Knight' })
    expect(characterIn(whole.state, 'c1').jobExp > 0 || characterIn(whole.state, 'c1').jobLevel > 1).toBe(true)

    const away = catchUp(state, data, span)
    expect(away.state).toEqual(whole.state)
  })

  it('with no roam the re-made party farms by rates, the same in one step and in minute steps', () => {
    const solo = soloOnField()
    const plain = { ...solo, parties: { ...solo.parties, p1: { ...solo.parties.p1!, roam: null, bossQueue: null } } }
    const state = applyCommand(plain, data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' }).state
    const span = KNIGHT_WAIT + 30 * 60_000
    const whole = advance(state, data, span, [])
    let sliced = state
    for (let at = 0; at < span; at += 60_000) sliced = advance(sliced, data, 60_000, []).state
    expect(sliced).toEqual(whole.state)
    expect(whole.state.parties.p1!.members).toEqual(['c1'])
    expect(whole.state.parties.p1!.background?.measures ?? 0).toBeGreaterThan(0)
    expect(catchUp(state, data, span).state).toEqual(whole.state)
  })

  it('does not clash with a party the player made meanwhile', () => {
    const started = applyCommand(soloOnField(), data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' })
    const withOther = play(started.state, data, { kind: 'createParty', name: 'Other' })
    expect(Object.keys(withOther.parties)).toEqual(['p2'])
    const { state } = advance(withOther, data, KNIGHT_WAIT)
    expect(Object.keys(state.parties).sort()).toEqual(['p1', 'p2'])
    expect(state.parties.p1).toMatchObject({ name: 'Lone', members: ['c1'] })
    expect(state.parties.p2).toEqual(withOther.parties.p2)
    expect(state.nextIds.party).toBe(3)
  })

  it('joins a party already under the old id when it has room; a full one makes it take a new id (final review I-2)', () => {
    const started = applyCommand(soloOnField(), data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' })
    let withOther = play(started.state, data, { kind: 'createParty', name: 'Other' })
    const readyAtMs = characterIn(withOther, 'c1').jobChange!.readyAtMs

    // Not normal play: something else holds p1, with room.
    const roomy = { ...withOther.parties.p2!, id: 'p1', name: 'Squatter' }
    const joined = advance({ ...withOther, parties: { ...withOther.parties, p1: roomy } }, data, KNIGHT_WAIT)
    expect(jobEvents(joined.events)[1]).toEqual({ kind: 'jobChangeRejoined', atMs: readyAtMs, characterId: 'c1', partyId: 'p1' })
    expect(joined.state.parties.p1).toMatchObject({ name: 'Squatter', members: ['c1'] })
    expect(joined.state.nextIds.party).toBe(3)
    expectConsistent(joined.state)

    // The same, full: the party is made again under a new id.
    withOther = { ...withOther, account: { ...withOther.account, slots: tuning.maxPartyMembers + 2 } }
    while (withOther.parties.p2!.members.length < tuning.maxPartyMembers) {
      const id = `c${withOther.nextIds.character}`
      withOther = play(
        withOther,
        data,
        { kind: 'createCharacter', name: `Filler${id}`, gender: 'Male', hair: { style: 1, color: 1 } },
        { kind: 'assignToParty', characterId: id, partyId: 'p2' }
      )
    }
    const full = { ...withOther.parties.p2!, id: 'p1', name: 'Squatter' }
    const characters = { ...withOther.characters }
    for (const id of full.members) characters[id] = { ...characters[id]!, partyId: 'p1' }
    const clash = { ...withOther, characters, parties: { p1: full } }
    expectConsistent(clash)
    const after = advance(clash, data, KNIGHT_WAIT)
    // Each new character came with a party of its own, so the next free id is further on.
    const newId = `p${clash.nextIds.party}`
    expect(jobEvents(after.events)[1]).toEqual({ kind: 'jobChangeRejoined', atMs: readyAtMs, characterId: 'c1', partyId: newId })
    expect(after.state.parties.p1!.members).toEqual(full.members)
    expect(after.state.parties[newId]).toMatchObject({ id: newId, name: 'Lone', members: ['c1'] })
    expect(characterIn(after.state, 'c1').partyId).toBe(newId)
    expect(after.state.nextIds.party).toBe(clash.nextIds.party + 1)
    expectConsistent(after.state)
  })

  it('assigning the waiting character to no party forgets the settings too', () => {
    const started = applyCommand(soloOnField(), data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' })
    const kept = play(started.state, data, { kind: 'assignToParty', characterId: 'c1', partyId: null })
    expect(characterIn(kept, 'c1').jobChange).toEqual({ toJob: 'Knight', readyAtMs: started.state.clockMs + KNIGHT_WAIT })
    const { state, events } = advance(kept, data, KNIGHT_WAIT)
    expect(jobEvents(events).map((e) => e.kind)).toEqual(['jobChanged'])
    expect(state.parties).toEqual({})
    expect(characterIn(state, 'c1').partyId).toBeNull()
  })
})

/**
 * Final review I-2: c1 and c2 share p1 on a field and both start a Knight change, c1 a minute before c2. c1 leaves
 * p1 to c2 (it keeps only `partyId`); c2, the last member, takes the snapshot and p1 is removed.
 */
function bothWaiting(): GameState {
  let state = farmAt(twoInP1(), data, 'prt_fild08')
  state = play(state, data, ...KNIGHT_ITEMS.map(([name, amount]): Command => ({ kind: 'debugGiveItem', itemId: itemId(data, name), amount })))
  state = play(state, data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' })
  state = advance(state, data, 60_000).state
  state = play(state, data, { kind: 'startJobChange', characterId: 'c2', toJob: 'Knight' })
  expect(state.parties.p1).toBeUndefined()
  expect(characterIn(state, 'c1').jobChange).toMatchObject({ partyId: 'p1' })
  expect(characterIn(state, 'c1').jobChange?.party).toBeUndefined()
  expect(characterIn(state, 'c2').jobChange).toMatchObject({ partyId: 'p1', party: { id: 'p1', targetMap: 'prt_fild08' } })
  return state
}

describe('two members of one party both waiting for a job change (final review I-2)', () => {
  it('the first to finish without the snapshot makes the party again from the other\'s; the other then joins it', () => {
    const waiting = bothWaiting()
    const c1Ready = characterIn(waiting, 'c1').jobChange!.readyAtMs
    const c2Ready = characterIn(waiting, 'c2').jobChange!.readyAtMs
    expect(c1Ready).toBeLessThan(c2Ready)

    const half = advance(waiting, data, c1Ready - waiting.clockMs)
    expect(jobEvents(half.events)).toEqual([
      { kind: 'jobChanged', atMs: c1Ready, characterId: 'c1', job: 'Knight' },
      { kind: 'jobChangeRejoined', atMs: c1Ready, characterId: 'c1', partyId: 'p1' }
    ])
    expect(half.state.parties.p1).toMatchObject({ members: ['c1'], targetMap: 'prt_fild08' })
    // The snapshot is used up; c2 keeps only where to go back to.
    expect(characterIn(half.state, 'c2').jobChange).toEqual({ toJob: 'Knight', readyAtMs: c2Ready, partyId: 'p1' })
    expectConsistent(half.state)

    const { state, events } = advance(half.state, data, c2Ready - half.state.clockMs)
    expect(jobEvents(events)).toEqual([
      { kind: 'jobChanged', atMs: c2Ready, characterId: 'c2', job: 'Knight' },
      { kind: 'jobChangeRejoined', atMs: c2Ready, characterId: 'c2', partyId: 'p1' }
    ])
    expect(state.parties.p1!.members).toEqual(['c1', 'c2'])
    expect(Object.keys(state.parties)).toEqual(['p1'])
    expect(state.nextIds.party).toBe(waiting.nextIds.party)
    expectConsistent(state)
  })

  it('the snapshot holder finishing first makes the party again; the other joins it', () => {
    const base = bothWaiting()
    const c1Change = characterIn(base, 'c1').jobChange!
    // c2 finishes first this time.
    const waiting = change(base, 'c1', { jobChange: { ...c1Change, readyAtMs: c1Change.readyAtMs + 2 * 60_000 } })
    const c1Ready = characterIn(waiting, 'c1').jobChange!.readyAtMs
    const c2Ready = characterIn(waiting, 'c2').jobChange!.readyAtMs
    expect(c2Ready).toBeLessThan(c1Ready)
    const { state, events } = advance(waiting, data, c1Ready - waiting.clockMs)
    expect(jobEvents(events)).toEqual([
      { kind: 'jobChanged', atMs: c2Ready, characterId: 'c2', job: 'Knight' },
      { kind: 'jobChangeRejoined', atMs: c2Ready, characterId: 'c2', partyId: 'p1' },
      { kind: 'jobChanged', atMs: c1Ready, characterId: 'c1', job: 'Knight' },
      { kind: 'jobChangeRejoined', atMs: c1Ready, characterId: 'c1', partyId: 'p1' }
    ])
    expect(state.parties.p1!.members).toEqual(['c2', 'c1'])
    expect(Object.keys(state.parties)).toEqual(['p1'])
    expectConsistent(state)
  })

  it('both finishing at the same moment: lowest id first, the same party for both', () => {
    const base = bothWaiting()
    const c2Ready = characterIn(base, 'c2').jobChange!.readyAtMs
    const waiting = change(base, 'c1', { jobChange: { ...characterIn(base, 'c1').jobChange!, readyAtMs: c2Ready } })
    const { state, events } = advance(waiting, data, c2Ready - waiting.clockMs)
    expect(jobEvents(events).map((e) => [e.kind, 'characterId' in e ? e.characterId : null])).toEqual([
      ['jobChanged', 'c1'],
      ['jobChangeRejoined', 'c1'],
      ['jobChanged', 'c2'],
      ['jobChangeRejoined', 'c2']
    ])
    expect(state.parties.p1!.members).toEqual(['c1', 'c2'])
    expectConsistent(state)
  })

  it('gives the same result in one step, in minute steps and through catchUp, nobody watching', () => {
    const state = bothWaiting()
    const span = KNIGHT_WAIT + 30 * 60_000 + 7
    const whole = advance(state, data, span, [])
    let sliced = state
    const slicedEvents: GameEvent[] = []
    for (let at = 0; at < span; at += 60_000) {
      const stepped = advance(sliced, data, Math.min(60_000, span - at), [])
      sliced = stepped.state
      slicedEvents.push(...stepped.events)
    }
    expect(sliced).toEqual(whole.state)
    expect(slicedEvents).toEqual(whole.events)
    expect(whole.state.parties.p1!.members).toEqual(['c1', 'c2'])
    expect(catchUp(state, data, span).state).toEqual(whole.state)
  })
})
