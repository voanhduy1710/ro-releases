import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createCharacter } from './create.ts'
import { gainExp, MAX_LEVEL_BASE_EXP, MAX_LEVEL_JOB_EXP } from './exp.ts'

const data = loadTestData()
const novice = createCharacter({ id: 'c1', name: 'Aya', gender: 'Female', hair: { style: 1, color: 1 } })
const baseExp = data.expTable('Novice', 'base')?.exp ?? []
const jobExp = data.expTable('Novice', 'job')?.exp ?? []
const points = data.statPoints.points

describe('gainExp', () => {
  it('does nothing without exp and does not touch the input', () => {
    const result = gainExp(novice, 0, 0, data)
    expect(result.character).toEqual(novice)
    expect(result.levelsGained).toEqual({ base: 0, job: 0 })
    expect(result.restoreHpSp).toBe(false)
  })

  it('keeps exp below the bar without levelling', () => {
    const result = gainExp(novice, (baseExp[0] ?? 0) - 1, 0, data)
    expect(result.character.baseLevel).toBe(1)
    expect(result.character.baseExp).toBe((baseExp[0] ?? 0) - 1)
    expect(result.restoreHpSp).toBe(false)
  })

  it('exactly exp[0] reaches base level 2 with the stat points the table gives', () => {
    const result = gainExp(novice, baseExp[0] ?? 0, 0, data)
    expect(result.character.baseLevel).toBe(2)
    expect(result.character.baseExp).toBe(0)
    expect(result.character.statPoints).toBe(48 + (points[1] ?? 0) - (points[0] ?? 0))
    expect(result.levelsGained).toEqual({ base: 1, job: 0 })
    expect(result.restoreHpSp).toBe(true)
    expect(novice.baseLevel).toBe(1)
  })

  it('exactly the job exp[0] gives job level 2 and one skill point, with no HP/SP restore', () => {
    const result = gainExp(novice, 0, jobExp[0] ?? 0, data)
    expect(result.character.jobLevel).toBe(2)
    expect(result.character.skillPoints).toBe(1)
    expect(result.levelsGained).toEqual({ base: 0, job: 1 })
    expect(result.restoreHpSp).toBe(false)
  })

  it('with multi_level_up off, a huge gain gives one level and keeps exp one below the old bar', () => {
    // pc.cpp:8252-8255: left-over exp is cut to (bar - 1); a second level follows only while that still reaches the next bar.
    const result = gainExp(novice, 1_000_000_000, 0, data)
    const bar = baseExp[0] ?? 0
    const nextBar = baseExp[1] ?? 0
    const expectedExtra = bar - 1 >= nextBar ? 1 : 0
    expect(result.character.baseLevel).toBeGreaterThanOrEqual(2)
    expect(result.character.baseLevel).toBe(2 + expectedExtra)
  })

  it('stops at the highest level and caps the exp as the reference does', () => {
    const at99 = { ...novice, job: 'Swordman', baseLevel: 99, jobLevel: 50 }
    const result = gainExp(at99, 2_000_000_000, 4_000_000_000, data)
    expect(result.character.baseLevel).toBe(99)
    expect(result.character.baseExp).toBe(MAX_LEVEL_BASE_EXP)
    expect(result.character.jobLevel).toBe(50)
    expect(result.character.jobExp).toBe(MAX_LEVEL_JOB_EXP)
    expect(result.levelsGained).toEqual({ base: 0, job: 0 })
    expect(result.restoreHpSp).toBe(false)
  })

  it('caps exp when levelling into the highest level', () => {
    const swordman = { ...novice, job: 'Swordman', baseLevel: 98, jobLevel: 49, baseExp: 0, jobExp: 0 }
    const result = gainExp(swordman, 900_000_000, 900_000_000, data)
    expect(result.character.baseLevel).toBe(99)
    expect(result.character.jobLevel).toBe(50)
    expect(result.character.baseExp).toBeLessThanOrEqual(MAX_LEVEL_BASE_EXP)
    expect(result.character.jobExp).toBeLessThanOrEqual(MAX_LEVEL_JOB_EXP)
  })

  it('job level stops at the job maximum of a Novice (10)', () => {
    let c = { ...novice, jobLevel: 9 }
    c = gainExp(c, 0, jobExp[8] ?? 0, data).character
    expect(c.jobLevel).toBe(10)
    const again = gainExp(c, 0, 1_000_000_000_000, data).character
    expect(again.jobLevel).toBe(10)
    expect(again.jobExp).toBe(MAX_LEVEL_JOB_EXP)
  })

  it('leaves an unknown job unchanged', () => {
    const odd = { ...novice, job: 'Nobody' }
    expect(gainExp(odd, 100, 100, data).character).toBe(odd)
  })
})
