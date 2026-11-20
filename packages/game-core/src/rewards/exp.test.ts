import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import type { Character, Settings } from '../state/types.ts'
import { deathPenalty, killExp } from './exp.ts'

const data = loadTestData()
const settings = (expRate: number): Settings => ({ expRate, dropRate: 100, debug: false })

function mob(id: number) {
  const found = data.mob(id)
  if (found === undefined) throw new Error(`missing monster ${id}`)
  return found
}

/** A character with only the fields the death penalty reads filled in meaningfully. */
function character(job: string, baseLevel: number, baseExp: number, jobLevel: number, jobExp: number): Character {
  return {
    id: 'c1', name: 'Test', gender: 'Male', hair: { style: 1, color: 1 }, job, baseLevel, jobLevel, baseExp, jobExp,
    stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 }, statPoints: 0, skillPoints: 0, skills: {},
    equipment: {}, carried: {}, hp: 1, sp: 1, buildPlan: { stats: [], skills: [] }, skillRules: [], restock: [],
    ammo: null, statuses: {}, partyId: null
  }
}

describe('killExp', () => {
  it('gives Anubis exp at rate 100 and three times that at rate 300', () => {
    expect(killExp(mob(1098), settings(100))).toEqual({ base: 28000, job: 22000 })
    expect(killExp(mob(1098), settings(300))).toEqual({ base: 84000, job: 66000 })
  })

  it('cuts to a whole number as the reference does when it loads the database', () => {
    // Poring: 2 base and 1 job exp; at 150% that is 3 and 1 (1.5 cut down).
    expect(killExp(mob(1002), settings(150))).toEqual({ base: 3, job: 1 })
  })
})

describe('deathPenalty', () => {
  // Swordman level 50 needs 115,254 base exp; its job level 10 needs 520.
  it('takes 1% of the exp the level needs: 50% held leaves 49%', () => {
    const before = character('Swordman', 50, 57627, 10, 260)
    const after = deathPenalty(before, data)
    expect(after.baseExp).toBe(57627 - 1152)
    expect(after.jobExp).toBe(260 - 5)
    expect(after.baseExp / 115254).toBeCloseTo(0.49, 2)
  })

  it('never goes below 0', () => {
    expect(deathPenalty(character('Swordman', 50, 0, 10, 0), data)).toMatchObject({ baseExp: 0, jobExp: 0 })
    expect(deathPenalty(character('Swordman', 50, 100, 10, 2), data)).toMatchObject({ baseExp: 0, jobExp: 0 })
  })

  it('does not change the character it was given', () => {
    const before = character('Swordman', 50, 57627, 10, 260)
    deathPenalty(before, data)
    expect(before.baseExp).toBe(57627)
  })

  it('costs a novice nothing', () => {
    const novice = character('Novice', 8, 20, 5, 10)
    expect(deathPenalty(novice, data)).toEqual(novice)
  })

  it('costs nothing at the highest base level', () => {
    expect(deathPenalty(character('Swordman', 99, 1000, 10, 100), data).baseExp).toBe(1000)
  })
})
