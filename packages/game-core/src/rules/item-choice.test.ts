import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { playerFighter } from '../engine/fighter.ts'
import { createNewGame } from '../engine/new-game.ts'
import { play, duel } from '../engine/test-kit.ts'
import { chooseAction } from './skill-rules.ts'

describe('healing-item rule eligibility', () => {
  const data = loadTestData()
  const state = play(createNewGame(1), data, { kind: 'createCharacter', name: 'Potion', gender: 'Male', hair: { style: 1, color: 0 } })
  const red = data.itemByName('Red_Potion')!.id
  const blue = data.itemByName('Blue_Potion')!.id
  it.each([red, blue])('skips item %i at full HP and SP', (itemId) => {
    const character = { ...state.characters.c1!, carried: { [itemId]: 3 }, skillRules: [{ id: 'always', when: { kind: 'always' as const }, then: { kind: 'item' as const, itemId } }] }
    const actor = playerFighter(character, state, data)
    expect(chooseAction(character, actor, duel(state, data, 1002, 0).encounter, data)).toEqual({ kind: 'attack' })
  })
  it('matches the deficient pool: a Red Potion cannot restore missing SP', () => {
    const character = { ...state.characters.c1!, carried: { [red]: 3 }, skillRules: [{ id: 'always', when: { kind: 'always' as const }, then: { kind: 'item' as const, itemId: red } }] }
    const actor = { ...playerFighter(character, state, data), sp: 0 }
    const encounter = duel(state, data, 1002, 0).encounter
    expect(chooseAction(character, actor, encounter, data)).toEqual({ kind: 'attack' })
    expect(chooseAction(character, { ...actor, hp: actor.hp - 1 }, encounter, data)).toEqual({ kind: 'item', itemId: red })
    expect(character.carried[red]).toBe(3)
  })
})
