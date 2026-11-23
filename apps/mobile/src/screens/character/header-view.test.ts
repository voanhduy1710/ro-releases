import { applyCommand, computeDerived, createNewGame, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { headerView } from './header-view.ts'

const data = getGameData()
const state: GameState = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
const character = { ...state.characters.c1!, baseExp: 7, hp: 20 }
const derived = computeDerived(character, state, data)

describe('headerView', () => {
  it('gives the names, levels, exp against the next level, and HP between fights', () => {
    const view = headerView(character, state.parties.p1, derived, data)
    expect(view).toMatchObject({ name: 'Aldric', job: 'Novice', baseLevel: 1, jobLevel: 1, hp: 20, maxHp: derived.maxHp })
    expect(view.base.value).toBe(7)
    expect(view.base.needed).toBeGreaterThan(0)
    expect(view.jobExp.needed).toBeGreaterThan(0)
  })

  it('leaves HP and SP out while the party is in a fight, because only the fight knows them', () => {
    const fighting = { ...state.parties.p1!, encounter: {} as never }
    expect(headerView(character, fighting, derived, data)).toMatchObject({ hp: null, sp: null })
  })
})
