import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { createNewGame } from '../engine/new-game.ts'
import { duel, farmAt, playRoster as play } from '../engine/test-kit.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import type { GameState } from '../state/types.ts'

const data = loadTestData()
const make = (name: string) => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } }) as const

function expectConsistent(state: GameState): void {
  for (const c of Object.values(state.characters)) {
    if (c.partyId === null) continue
    expect(state.parties[c.partyId]?.members).toContain(c.id)
  }
  for (const p of Object.values(state.parties)) {
    for (const id of p.members) expect(state.characters[id]?.partyId).toBe(p.id)
  }
}

/** Party p1 holds c1 and is mid-fight on prt_fild08 with c1 at 9 HP. */
function midFight(): GameState {
  const state = farmAt(play(createNewGame(7), data, make('A')), data, 'prt_fild08')
  const fight = duel(state, data, 1002, 0)
  const hurt = { ...fight.encounter.players[0]!, hp: 9 }
  return { ...state, parties: { p1: { ...state.parties.p1!, encounter: { ...fight.encounter, players: [hurt] } } } }
}

describe('party administration', () => {
  it('creates, renames and numbers parties without reusing ids', () => {
    let state = play(createNewGame(1), data, { kind: 'createParty', name: '  Alpha ' }, { kind: 'createParty', name: 'Beta' })
    expect(state.parties.p1).toMatchObject({ name: 'Alpha', members: [], activity: { kind: 'idle' }, encounter: null })
    state = play(state, data, { kind: 'renameParty', partyId: 'p2', name: 'Gamma' }, { kind: 'disbandParty', partyId: 'p2' }, { kind: 'createParty', name: 'Delta' })
    expect(Object.keys(state.parties)).toEqual(['p1', 'p3'])
    expect(applyCommand(state, data, { kind: 'createParty', name: '' }).error?.kind).toBe('invalidInput')
    expect(applyCommand(state, data, { kind: 'renameParty', partyId: 'p9', name: 'X' }).error?.kind).toBe('unknownParty')
    expect(applyCommand(state, data, { kind: 'renameParty', partyId: 'p1', name: 'x'.repeat(24) }).error?.kind).toBe('invalidInput')
    expect(applyCommand(state, data, { kind: 'disbandParty', partyId: 'p9' }).error?.kind).toBe('unknownParty')
  })

  it('refuses setPartyMap for an empty party, so it cannot travel for free (F10)', () => {
    const made = play(createNewGame(1), data, { kind: 'createParty', name: 'Empty' })
    const refused = applyCommand(made, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    expect(refused.error).toMatchObject({ kind: 'rule', rule: 'emptyParty' })
    expect(refused.state).toBe(made)
  })

  it('refuses a 13th member with partyFull', () => {
    let state: GameState = createNewGame(1)
    state = { ...state, account: { ...state.account, slots: 13 } }
    for (let n = 0; n < 13; n++) state = play(state, data, make(`C${n}`))
    state = play(state, data, { kind: 'createParty', name: 'Big' })
    const big = 'p14'
    for (let n = 1; n <= 12; n++) state = play(state, data, { kind: 'assignToParty', characterId: `c${n}`, partyId: big })
    const refused = applyCommand(state, data, { kind: 'assignToParty', characterId: 'c13', partyId: big })
    expect(refused.error).toMatchObject({ kind: 'partyFull', partyId: big, max: 12 })
    expect(refused.state).toBe(state)
  })

  it('moves a character from p1 to p2', () => {
    let state = play(createNewGame(1), data, make('A'), make('B'))
    state = play(state, data, { kind: 'assignToParty', characterId: 'c1', partyId: 'p2' })
    expect(state.parties.p1!.members).toEqual([])
    expect(state.parties.p2!.members).toEqual(['c2', 'c1'])
    expect(state.characters.c1!.partyId).toBe('p2')
    expectConsistent(state)
    expect(applyCommand(state, data, { kind: 'assignToParty', characterId: 'c1', partyId: 'p2' }).state).toBe(state)
    expect(applyCommand(state, data, { kind: 'assignToParty', characterId: 'c9', partyId: 'p2' }).error?.kind).toBe('unknownCharacter')
    expect(applyCommand(state, data, { kind: 'assignToParty', characterId: 'c1', partyId: 'p9' }).error?.kind).toBe('unknownParty')
  })

  // Owner decision L3: a member leaving a fight, or a disband, loses it (cases in lose-fight-on-change.test.ts). The
  // Novice of midFight pays no death penalty, so its exp stays 0.
  it('assigning away the last member of a fighting party loses the fight: it dies, the party is idle in its town', () => {
    const state = play(midFight(), data, make('B'))
    const before = deepFreeze(state)
    const result = applyCommand(before, data, { kind: 'assignToParty', characterId: 'c1', partyId: 'p2' })
    expect(result.error).toBeNull()
    expect(result.state.parties.p1).toMatchObject({ members: [], activity: { kind: 'idle' }, encounter: null, location: state.parties.p1!.town })
    expect(result.state.characters.c1).toMatchObject({ hp: 0, partyId: 'p2', baseExp: 0 })
    expectConsistent(result.state)
  })

  it('leaves the fight of the receiving party running (owner answer 2026-11-30)', () => {
    const state = play(midFight(), data, make('B'))
    const result = applyCommand(deepFreeze(state), data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    expect(result.error).toBeNull()
    expect(result.state.parties.p1).toMatchObject({ members: ['c1', 'c2'], location: 'prt_fild08', wipeStreak: 0 })
    expect(result.state.parties.p1!.encounter).toEqual(state.parties.p1!.encounter)
    expect(result.state.characters.c1).toBe(state.characters.c1)
    expect(result.state.parties.p2).toMatchObject({ members: [], activity: { kind: 'idle' } })
    expectConsistent(result.state)
  })

  it('assigning to no party leaves the character doing nothing', () => {
    const result = applyCommand(midFight(), data, { kind: 'assignToParty', characterId: 'c1', partyId: null })
    expect(result.error).toBeNull()
    expect(result.state.characters.c1!.partyId).toBeNull()
    expect(result.state.parties.p1).toMatchObject({ members: [], activity: { kind: 'idle' }, encounter: null })
    expectConsistent(result.state)
  })

  it('disbanding a party in a fight loses it first: the members are freed dead', () => {
    const result = applyCommand(deepFreeze(midFight()), data, { kind: 'disbandParty', partyId: 'p1' })
    expect(result.error).toBeNull()
    expect(result.state.parties.p1).toBeUndefined()
    expect(result.state.characters.c1).toMatchObject({ partyId: null, hp: 0 })
    expectConsistent(result.state)
  })

  it('disbands a party of several members and leaves each without a party', () => {
    let state = play(createNewGame(1), data, make('A'), make('B'), make('C'))
    state = play(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' }, { kind: 'assignToParty', characterId: 'c3', partyId: 'p1' })
    state = play(state, data, { kind: 'disbandParty', partyId: 'p1' })
    expect(state.parties.p1).toBeUndefined()
    for (const id of ['c1', 'c2', 'c3']) expect(state.characters[id]!.partyId).toBeNull()
    expectConsistent(state)
    expect(applyCommand(state, data, { kind: 'assignToParty', characterId: 'c1', partyId: null }).state).toBe(state)
  })

  it('a party on the road with its last member removed stands idle on a valid map', () => {
    let state = play(createNewGame(1), data, make('A'))
    const route = { kind: 'travelling' as const, route: ['prt_fild08'], arriveAtMs: 120_000, to: 'map' as const }
    state = { ...state, parties: { p1: { ...state.parties.p1!, activity: route } } }
    expect(state.parties.p1!.activity.kind).toBe('travelling')
    state = play(state, data, { kind: 'deleteCharacter', characterId: 'c1' })
    expect(state.parties.p1).toMatchObject({ members: [], activity: { kind: 'idle' }, encounter: null })
    expect(data.map(state.parties.p1!.location)).toBeDefined()
  })
})
