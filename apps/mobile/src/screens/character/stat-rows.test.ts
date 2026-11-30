import { applyCommand, computeDerived, createNewGame, type Command, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { affordableRaises, statRows, statText, statusNumbers, weightText } from './stat-rows.ts'

const data = getGameData()

function game(...commands: Command[]): GameState {
  let state = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
  for (const command of commands) state = applyCommand(state, data, command).state
  return state
}

describe('statRows', () => {
  it('lists the six stats with their cost and a + that is on while the points last', () => {
    const state = game()
    const character = state.characters.c1!
    const rows = statRows(character, computeDerived(character, state, data))
    expect(rows.map((row) => row.label)).toEqual(['STR', 'AGI', 'VIT', 'INT', 'DEX', 'LUK'])
    expect(rows[0]).toMatchObject({ base: 1, cost: 2, canRaise: true, reason: null })
  })

  it("turns the + off, with the engine's reason, when the points run short", () => {
    const state = game()
    const poor = { ...state.characters.c1!, statPoints: 1 }
    const row = statRows(poor, computeDerived(poor, state, data))[0]!
    expect(row.canRaise).toBe(false)
    expect(row.reason).toMatch(/costs 2 points, 1 left/)
  })

  it('shows what gear and job add as the bonus', () => {
    const state = game()
    const character = state.characters.c1!
    const derived = computeDerived(character, state, data)
    const row = statRows(character, { stats: { ...derived.stats, str: derived.stats.str + 3 } })[0]!
    expect(row.bonus).toBe(3)
  })
})

describe('affordableRaises', () => {
  it('counts the raises the points pay for, up to what was asked', () => {
    const character = game().characters.c1!
    expect(affordableRaises(character, 'str', 1)).toBe(1)
    const many = affordableRaises(character, 'str', 10)
    expect(many).toBeGreaterThan(1)
    expect(many).toBeLessThanOrEqual(10)
    expect(affordableRaises({ ...character, statPoints: 0 }, 'str', 10)).toBe(0)
  })
})

describe('statText', () => {
  it('prints base and bonus as the client does', () => {
    expect(statText({ base: 10, bonus: 3 })).toBe('10+3')
    expect(statText({ base: 10, bonus: 0 })).toBe('10')
    expect(statText({ base: 10, bonus: -2 })).toBe('10-2')
  })
})

describe('statusNumbers (Pre-Renewal split, pc.hpp:1254-1272)', () => {
  it('cuts critical and perfect dodge to whole numbers and prints weights in whole units', () => {
    const state = game()
    const character = state.characters.c1!
    const derived = computeDerived(character, state, data)
    const numbers = statusNumbers(character, { ...derived, critical: 119, perfectDodge: 19 })
    expect(numbers.critical).toBe('11')
    expect(numbers.flee).toBe(`${derived.flee} + 1`)
    expect(numbers.matk).toBe(`${derived.matkMin} ~ ${derived.matkMax}`)
    expect(numbers.aspd).toBe(String(derived.aspd))
    expect(numbers.statusPoint).toBe(String(character.statPoints))
    expect(numbers.guild).toBe('')
    expect(weightText({ weightCarried: 1105, weightLimit: 35200 })).toBe('110 / 3520')
  })

  it('puts weapon attack on the left of Atk and only the refine attack on the right; the arrow is in neither', () => {
    const state = game()
    const derived = computeDerived(state.characters.c1!, state, data)
    const fake = {
      ...derived,
      baseAtk: 52,
      weaponAtk: 100,
      arrowAtk: 30,
      leftWeapon: { atk: 43, level: 1, type: 'Dagger' as const, element: 'Neutral' as const, refine: 4 },
      bonuses: { ...derived.bonuses, refine: { weaponAtk: 14, weaponOverRefine: 0, leftWeaponAtk: 8, leftWeaponOverRefine: 0, armorDef: 0 } }
    }
    expect(statusNumbers({ statPoints: 0 }, fake).atk).toBe('195 + 22')
  })

  it('shows hard + soft defence, and soft magic defence without the VIT half, never below 0', () => {
    const state = game()
    const derived = computeDerived(state.characters.c1!, state, data)
    const fake = { ...derived, def: 26, def2: 95, mdef: 29, mdef2: 5 + 30, stats: { ...derived.stats, vit: 61 } }
    expect(statusNumbers({ statPoints: 0 }, fake).def).toBe('26 + 95')
    expect(statusNumbers({ statPoints: 0 }, fake).mdef).toBe('29 + 5')
    expect(statusNumbers({ statPoints: 0 }, { ...fake, mdef2: 10 }).mdef).toBe('29 + 0')
  })
})
