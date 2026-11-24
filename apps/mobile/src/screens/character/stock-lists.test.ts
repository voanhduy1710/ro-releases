import { applyCommand, createNewGame, type Character, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { carriedRows, clampAmount, restockCandidates, restockRows, restockSummary, ruleSuggestions, withAmount, withoutLine } from './stock-lists.ts'

const data = getGameData()
const made: GameState = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
const character: Character = { ...made.characters.c1!, restock: [{ itemId: 501, amount: 50 }], carried: { 501: 5 } }
const state: GameState = { ...made, account: { ...made.account, storage: { ...made.account.storage, stacks: { 501: 20, 909: 7 } } } }

describe('restock lines', () => {
  it('sets an amount, adds a missing line, clamps and removes', () => {
    expect(withAmount(character.restock, 501, 60)).toEqual([{ itemId: 501, amount: 60 }])
    expect(withAmount(character.restock, 502, 10)).toEqual([{ itemId: 501, amount: 50 }, { itemId: 502, amount: 10 }])
    expect(withAmount(character.restock, 501, -5)).toEqual([{ itemId: 501, amount: 0 }])
    expect(clampAmount(5000)).toBe(999)
    expect(clampAmount(Number.NaN)).toBe(0)
    expect(withoutLine(character.restock, 501)).toEqual([])
  })

  it('names the lines and offers shop potions that are not listed yet', () => {
    expect(restockRows(character, data)).toEqual([{ itemId: 501, name: 'Red Potion', amount: 50 }])
    const names = restockCandidates(character, data).map((row) => row.name)
    expect(names).toContain('Orange Potion')
    expect(names).not.toContain('Red Potion')
  })
})

describe('restockSummary', () => {
  it('names each line with its amount, and says when nothing is listed', () => {
    expect(restockSummary({ ...character, restock: [{ itemId: 501, amount: 20 }, { itemId: 601, amount: 5 }] }, data)).toBe('Red Potion ×20, Fly Wing ×5')
    expect(restockSummary({ ...character, restock: [] }, data)).toBe('Nothing listed')
  })
})

describe('carriedRows', () => {
  it('shows healing items carried or in storage, with both amounts, and leaves out what cannot be used', () => {
    const rows = carriedRows(character, state, data)
    expect(rows).toEqual([{ itemId: 501, name: 'Red Potion', amount: 5, inStorage: 20 }])
  })
})

describe('ruleSuggestions', () => {
  it("offers what the character's rules consume and the restock list lacks", () => {
    const safetyWall = data.skillByName('MG_SAFETYWALL')!.id
    const rules: Character['skillRules'] = [
      { id: 'a', when: { kind: 'always' }, then: { kind: 'skill', skillId: safetyWall, level: 1 } },
      { id: 'b', when: { kind: 'selfHpBelow', percent: 50 }, then: { kind: 'item', itemId: 501 } }
    ]
    expect(ruleSuggestions({ ...character, skillRules: rules }, data)).toEqual([{ itemId: 717, name: 'Blue Gemstone', amount: 0 }])
  })
})
