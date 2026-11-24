import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { addCharacter, characterIn, debugGame, skillId } from '../engine/test-kit.ts'
import type { SkillRule } from '../state/types.ts'
import { ruleSupplies } from './rule-supplies.ts'

const data = loadTestData()

describe('ruleSupplies', () => {
  it("lists what the rules consume: Acid Demonstration's two bottles, a potion rule's potion, each once", () => {
    const { state, id } = addCharacter(debugGame(), data, { job: 'Creator', baseLevel: 70, jobLevel: 40 })
    const acid = skillId(data, 'CR_ACIDDEMONSTRATION')
    const pitcher = skillId(data, 'CR_SLIMPITCHER')
    const rules: SkillRule[] = [
      { id: 'a', when: { kind: 'always' }, then: { kind: 'skill', skillId: acid, level: 5 } },
      { id: 'b', when: { kind: 'selfHpBelow', percent: 50 }, then: { kind: 'item', itemId: 501 } },
      { id: 'c', when: { kind: 'always' }, then: { kind: 'skill', skillId: acid, level: 1 } },
      // Slim Potion Pitcher level 7 throws a Yellow Slim Potion (requiredItems: level % 11 - 1).
      { id: 'd', when: { kind: 'always' }, then: { kind: 'skill', skillId: pitcher, level: 7 } },
      { id: 'e', when: { kind: 'always' }, then: { kind: 'attack' } }
    ]
    expect(ruleSupplies({ ...characterIn(state, id), skillRules: rules }, data)).toEqual([7135, 7136, 501, 546])
  })
})
