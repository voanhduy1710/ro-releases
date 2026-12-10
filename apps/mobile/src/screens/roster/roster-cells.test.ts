import { applyCommand, buildPlanPreset, createNewGame, type BuildPlan } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { moveStep, presetOfPlan, removeStep, stepRows } from './plan-steps.ts'
import { deleteConfirmed, priceText, rosterCells, shortCreationProblem } from './roster-cells.ts'

const data = getGameData()

describe('roster cells (stage 4 Task 9)', () => {
  it('shows 12 open and 18 locked cells in a new game, the first locked one for 1,000,000 z', () => {
    const cells = rosterCells(createNewGame(1), data)
    expect(cells).toHaveLength(30)
    expect(cells.filter((cell) => cell.kind === 'open')).toHaveLength(12)
    const locked = cells.filter((cell) => cell.kind === 'locked')
    expect(locked).toHaveLength(18)
    expect(locked.filter((cell) => cell.kind === 'locked' && cell.buyable)).toHaveLength(1)
    const first = locked[0]
    expect(first?.kind === 'locked' && first.buyable && priceText(first.price)).toBe('1,000,000 z')
  })

  it('puts characters first, then the free slots', () => {
    const made = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 2, color: 0 } })
    const cells = rosterCells(made.state, data)
    expect(cells[0]?.kind).toBe('character')
    expect(cells.filter((cell) => cell.kind === 'open')).toHaveLength(11)
  })

  it('words a closed "+ New" in one short line (Task 4.1)', () => {
    const fresh = createNewGame(1)
    expect(shortCreationProblem(fresh)).toBeNull()
    const made = applyCommand(fresh, data, { kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 2, color: 0 } }).state
    expect(shortCreationProblem(made)).toBe('Needs base Lv 30')
    expect(shortCreationProblem({ ...made, account: { ...made.account, slots: 1 } })).toBe('Slots full')
  })

  it('asks for the exact name before a delete', () => {
    expect(deleteConfirmed(' Ann ', 'Ann')).toBe(true)
    expect(deleteConfirmed('ann', 'Ann')).toBe(false)
  })
})

describe('build plan steps', () => {
  const plan: BuildPlan = { stats: [{ stat: 'str', upTo: 10 }, { stat: 'agi', upTo: 20 }], skills: [{ skillId: 1, upTo: 9 }] }

  it('moves and removes steps inside one list, leaving the other alone', () => {
    expect(moveStep(plan, 'stats', 1, -1).stats.map((step) => step.stat)).toEqual(['agi', 'str'])
    expect(moveStep(plan, 'stats', 0, -1)).toBe(plan)
    expect(removeStep(plan, 'skills', 0)).toEqual({ stats: plan.stats, skills: [] })
    expect(plan.stats[0]?.stat).toBe('str')
  })

  it('names the steps and knows a preset', () => {
    const made = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 2, color: 0 }, buildPlan: 'mage' })
    const character = made.state.characters.c1!
    expect(presetOfPlan(character.buildPlan)).toBe('mage')
    expect(presetOfPlan(plan)).toBeNull()
    const rows = stepRows(buildPlanPreset('mage')!, character, data)
    expect(rows[0]?.text).toBe('VIT to 10')
    expect(rows.find((row) => row.list === 'skills')?.text).toMatch(/to 9$/)
  })
})
