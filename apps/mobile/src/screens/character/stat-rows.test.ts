import { applyCommand, computeDerived, createNewGame, type Command, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { affordableRaises, derivedLines, statRows, weightText } from './stat-rows.ts'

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

describe('derivedLines', () => {
  it('prints critical and perfect dodge from tenths and the weights in whole units', () => {
    const state = game()
    const derived = computeDerived(state.characters.c1!, state, data)
    const lines = Object.fromEntries(derivedLines(derived).map((line) => [line.label, line.value]))
    expect(lines.Critical).toBe((derived.critical / 10).toFixed(1))
    expect(lines.Flee).toBe(`${derived.flee} + ${(derived.perfectDodge / 10).toFixed(1)}`)
    expect(lines.Matk).toBe(`${derived.matkMin} ~ ${derived.matkMax}`)
    expect(lines.Aspd).toBe(String(derived.aspd))
    expect(weightText({ weightCarried: 1105, weightLimit: 35200 })).toBe('110 / 3520')
  })
})
