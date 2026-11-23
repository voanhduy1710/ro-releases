import { applyCommand, createNewGame, type Command, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { characterIds, holdText, partyRows, pickRows } from './party-rows.ts'

const data = getGameData()
const name = (map: string): string => `Name of ${map} (${map})`

function run(state: GameState, ...commands: Command[]): GameState {
  for (const command of commands) {
    const result = applyCommand(state, data, command)
    if (result.error !== null) throw new Error(result.error.message)
    state = result.state
  }
  return state
}

const make = (n: string): Command => ({ kind: 'createCharacter', name: n, gender: 'Male', hair: { style: 1, color: 0 } })

describe('partyRows (stage 4 Task 9)', () => {
  it('lists every party in id order with its map as name + code, and marks a held party', () => {
    let state = run(createNewGame(1), make('Ann'), make('Bob'))
    state = run(state, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    const held = state.parties.p2!
    state = { ...state, parties: { ...state.parties, p2: { ...held, activity: { kind: 'held', reason: 'wipes' } } } }
    const rows = partyRows(state, name)
    expect(rows.map((row) => row.partyId)).toEqual(['p1', 'p2'])
    expect(rows[0]?.map).toBe('Name of prt_fild08 (prt_fild08)')
    expect(rows[0]?.held).toBeNull()
    expect(rows[1]?.held).toBe('wipes')
    expect(rows[1]?.activity).toBe('Held in town')
    expect(rows[0]?.expPerHour).toBeNull()
    expect(holdText('restockFailed')).toContain('restock')
  })

  it('orders ids by number and offers every character not in the party to the picker', () => {
    const state = run(createNewGame(1), ...Array.from({ length: 11 }, (_, n) => make(`C${n + 1}`)))
    expect(characterIds(state).slice(8)).toEqual(['c9', 'c10', 'c11'])
    const rows = pickRows(state, data, 'p1')
    expect(rows.map((row) => row.characterId)).not.toContain('c1')
    expect(rows).toHaveLength(10)
    expect(rows[0]?.from).toBe(state.parties.p2?.name)
  })
})
