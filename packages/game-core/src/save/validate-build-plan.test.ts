import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { addCharacter, debugGame } from '../engine/test-kit.ts'
import { shapeProblem } from './validate.ts'

const data = loadTestData()

function saveWith(buildPlan: unknown): unknown {
  const { state, id } = addCharacter(debugGame(), data, { job: 'Novice', baseLevel: 1, jobLevel: 1 })
  const copy = JSON.parse(JSON.stringify(state)) as { characters: Record<string, { buildPlan: unknown }> }
  copy.characters[id]!.buildPlan = buildPlan
  return copy
}

describe('save validation of buildPlan', () => {
  it('accepts a good plan and refuses a plan that is not two lists of good steps', () => {
    expect(shapeProblem(saveWith({ stats: [{ stat: 'str', upTo: 9 }], skills: [{ skillId: 5, upTo: 3 }] }))).toBeNull()
    expect(shapeProblem(saveWith({ stats: [], skills: [] }))).toBeNull()
    const bad: unknown[] = [
      {},
      { stats: [] },
      { stats: 'x', skills: [] },
      { stats: [{ stat: 'luck', upTo: 5 }], skills: [] },
      { stats: [], skills: [{ skillId: 0, upTo: 1 }] },
      { stats: new Array(33).fill({ stat: 'str', upTo: 5 }), skills: [] }
    ]
    for (const one of bad) expect(shapeProblem(saveWith(one))).toMatch(/buildPlan/)
  })
})
