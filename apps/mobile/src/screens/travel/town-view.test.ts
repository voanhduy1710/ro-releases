import { describe, expect, it, vi } from 'vitest'
import { applyCommand, createNewGame, type Command, type GameState } from '@ro-idle/game-core'
import { getGameData } from '../../data/game-data.ts'
import { townAction } from './town-view.ts'

vi.mock('../../data/asset-index.ts', () => ({ assetIndex: { mapDisplayName: (map: string) => map } }))

const data = getGameData()

function play(state: GameState, ...commands: Command[]): GameState {
  for (const command of commands) {
    const result = applyCommand(state, data, command)
    if (result.error !== null) throw new Error(result.error.message)
    state = result.state
  }
  return state
}

const fresh = (): GameState => play(createNewGame(1), { kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 } })
const withParty = (state: GameState, patch: Partial<GameState['parties'][string]>): GameState => ({ ...state, parties: { ...state.parties, p1: { ...state.parties.p1!, ...patch } } })

describe('townAction', () => {
  it('sends a party in a field home', () => {
    const state = withParty(fresh(), { location: 'prt_fild08', targetMap: 'prt_fild08', town: 'prontera', activity: { kind: 'idle' } })
    expect(townAction(state, data, 'p1')).toEqual({ kind: 'home', town: 'prontera' })
  })
  it('opens the city list for a party idle in a town', () => {
    const state = withParty(fresh(), { location: 'prontera', town: 'prontera', targetMap: null, activity: { kind: 'idle' }, encounter: null })
    expect(townAction(state, data, 'p1')).toEqual({ kind: 'cityList' })
  })
  it('counts a held party in a town as in town', () => {
    const state = withParty(fresh(), { location: 'prontera', town: 'prontera', activity: { kind: 'held', reason: 'wipes' } })
    expect(townAction(state, data, 'p1')).toEqual({ kind: 'cityList' })
  })
  it('does nothing for a party already travelling to its town', () => {
    const state = withParty(fresh(), { location: 'prt_fild08', targetMap: null, town: 'prontera', activity: { kind: 'travelling', route: ['prontera'], arriveAtMs: 1e9, to: 'town' } })
    const action = townAction(state, data, 'p1')
    expect(action.kind).toBe('none')
    expect(action.kind === 'none' && action.reason).toBe('On the way to prontera')
  })
  it('sends a party on the training ground home', () => {
    const state = withParty(fresh(), { location: 'new_1-3', targetMap: 'new_1-3', activity: { kind: 'idle' } })
    expect(townAction(state, data, 'p1').kind).toBe('home')
  })
  it('does nothing for an idle party already at its home on the training ground', () => {
    const state = withParty(fresh(), { location: 'new_1-1', town: 'new_1-1', targetMap: null, activity: { kind: 'idle' } })
    expect(townAction(state, data, 'p1')).toEqual({ kind: 'none', reason: 'Already in new_1-1' })
  })
  it('does nothing for a party with no members', () => {
    const state = withParty(fresh(), { members: [] })
    expect(townAction(state, data, 'p1')).toEqual({ kind: 'none', reason: 'No members' })
  })
})
