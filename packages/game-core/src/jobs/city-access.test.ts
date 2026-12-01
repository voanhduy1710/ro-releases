import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { createNewGame } from '../engine/new-game.ts'
import { advance } from '../engine/advance.ts'
import { duel, farmAt, play } from '../engine/test-kit.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import type { GameState, Party } from '../state/types.ts'
import { cityAccessProblem } from '../world/city-access.ts'
import { ISLAND_TOWNS } from '../party/city-travel.ts'

const data = loadTestData()
const make = { kind: 'createCharacter', name: 'Town', gender: 'Male', hair: { style: 1, color: 0 } } as const
const fresh = () => play(createNewGame(1), data, make)
const at = (state: GameState, party: Partial<Party>): GameState => ({ ...state, parties: { ...state.parties, p1: { ...state.parties.p1!, ...party } } })

describe('town-only city actions (owner 2026-12-01)', () => {
  it('refuses job choice, clearing its goal and city travel on a field, preserving the running fight, HP, streak and RNG', () => {
    const field = farmAt(fresh(), data, 'prt_fild08')
    const fighting = deepFreeze(at(field, { encounter: duel(field, data, 1002, 0).encounter }))
    for (const state of [field, fighting]) {
      for (const command of [
        { kind: 'chooseJob', characterId: 'c1', toJob: 'Swordman' },
        { kind: 'chooseJob', characterId: 'c1', toJob: null },
        { kind: 'sendPartyToTown', partyId: 'p1', town: 'geffen' }
      ] as const) {
        const result = applyCommand(state, data, command)
        expect(result.state).toBe(state)
        expect(result.error).toMatchObject({ kind: 'rule', rule: 'townOnly', message: 'Go to a town first' })
      }
    }
  })

  it('refuses travelling, resting and background field parties even if a trip currently passes through town', () => {
    const state = fresh()
    const parties: Partial<Party>[] = [
      { location: 'prontera', activity: { kind: 'travelling', route: ['prt_fild08'], arriveAtMs: 120_000, to: 'map' } },
      { location: 'prt_fild08', activity: { kind: 'resting', sinceMs: 0, nextTickAtMs: 1000 } },
      { location: 'prt_fild08', activity: { kind: 'fighting', nextEncounterAtMs: null }, background: { rates: null } } as Partial<Party>
    ]
    for (const party of parties) {
      const placed = at(state, party)
      expect(cityAccessProblem(data, placed.parties.p1, placed.characters.c1)).toBe('Go to a town first')
    }
  })

  it('permits a Novice first choice in the training grounds between encounters, never during one', () => {
    const state = play(createNewGame(1), data, { ...make, start: 'trainingGround' })
    expect(cityAccessProblem(data, state.parties.p1, state.characters.c1)).toBeNull()
    const fighting = deepFreeze(at(state, { encounter: duel(state, data, 1002, 0).encounter }))
    const result = applyCommand(fighting, data, { kind: 'chooseJob', characterId: 'c1', toJob: 'Swordman' })
    expect(result.state).toBe(fighting)
    expect(result.error?.message).toBe('Finish the fight first')
    const chosen = play(state, data, { kind: 'chooseJob', characterId: 'c1', toJob: 'Swordman' })
    expect(chosen.parties.p1!.location).toBe('izlude')
    const back = at(chosen, { location: 'new_1-3', activity: { kind: 'idle' } })
    expect(cityAccessProblem(data, back.parties.p1, back.characters.c1)).toBe('Go to a town first')
  })

  it.each(ISLAND_TOWNS)('travels directly to %s and back from town, without a ship fee, in one map of travel time', (town) => {
    const state = fresh()
    const sent = play(state, data, { kind: 'sendPartyToTown', partyId: 'p1', town })
    expect(sent.parties.p1!.activity).toEqual({ kind: 'travelling', to: 'town', route: [town], arriveAtMs: 120_000 })
    expect(sent.account.zeny).toBe(state.account.zeny)
    const arrived = advance(sent, data, 180_000).state
    expect(arrived.parties.p1!.location).toBe(town)
    const back = play(arrived, data, { kind: 'sendPartyToTown', partyId: 'p1', town: 'prontera' })
    expect(back.parties.p1!.activity).toEqual({ kind: 'travelling', to: 'town', route: ['prontera'], arriveAtMs: 300_000 })
  })
})
