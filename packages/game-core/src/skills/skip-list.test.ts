import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import './all.ts'
import { hasSkillHandler } from './registry.ts'
import { skippedSkills } from './skip-list.ts'
import { stage6Skills } from './stage6-list.ts'

const data = loadTestData()

describe('skip list', () => {
  it('names real skills and counts 55 and 7', () => {
    expect(Object.keys(skippedSkills)).toHaveLength(55)
    expect(stage6Skills).toHaveLength(7)
    expect(new Set(stage6Skills).size).toBe(7)
    for (const name of [...Object.keys(skippedSkills), ...stage6Skills]) expect(data.skillByName(name), name).toBeDefined()
  })

  it('has the planned group sizes and a reason for each', () => {
    const counts: Record<string, number> = {}
    for (const s of Object.values(skippedSkills)) {
      counts[s.group] = (counts[s.group] ?? 0) + 1
      expect(s.reason.length).toBeGreaterThan(0)
    }
    expect(counts).toEqual({ travel: 8, shops: 5, crafting: 20, soulLink: 4, nothingToActOn: 15, ownerDecides: 3 })
  })

  it('keeps the two lists apart', () => {
    for (const name of stage6Skills) expect(skippedSkills[name], name).toBeUndefined()
  })

  it('has no handler for a skipped or stage 6 skill today, except the stage 6 skills already built', () => {
    // Stage 6 Task 1 (gear/refine.ts) and Task 5 (skills/homunculus.ts).
    const built = ['WS_WEAPONREFINE', 'AM_CALLHOMUN', 'AM_RESURRECTHOMUN', 'AM_BIOETHICS']
    for (const name of built) expect(hasSkillHandler(data.skillByName(name)?.id ?? -1), name).toBe(true)
    for (const name of [...Object.keys(skippedSkills), ...stage6Skills.filter((n) => !built.includes(n))]) {
      const skill = data.skillByName(name)
      expect(skill !== undefined && hasSkillHandler(skill.id), name).toBe(false)
    }
  })
})
