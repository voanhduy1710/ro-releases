import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { dressed } from '../equipment/test-kit.ts'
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

  it('leaves gemstones out when worn gear makes them free (Mistress card), but Hocus Pocus still needs one', () => {
    const mistress = data.itemByName('Mistress_Card')!.id
    const shirt = data.itemByName('Cotton_Shirt')!.id
    const sw = skillId(data, 'MG_SAFETYWALL')
    const gem = skillId(data, 'SA_ABRACADABRA')
    const rules: SkillRule[] = [
      { id: 'a', when: { kind: 'always' }, then: { kind: 'skill', skillId: sw, level: 1 } },
      { id: 'b', when: { kind: 'always' }, then: { kind: 'skill', skillId: gem, level: 1 } }
    ]
    const bare = dressed('Wizard', {}, { skillRules: rules })
    const worn = dressed('Wizard', { armor: { item: shirt, cards: [mistress] } }, { skillRules: rules })
    const without = ruleSupplies(bare.character, data, bare.state)
    expect(without).toContain(715 /* any gemstone */ ) // sanity: the rules do use gemstones
    const withCard = ruleSupplies(worn.character, data, worn.state)
    expect(without).toContain(717 /* Blue Gemstone: Safety Wall */)
    expect(withCard.filter((id) => [716, 717].includes(id))).toEqual([])
    expect(withCard).toContain(715 /* Hocus Pocus keeps its Yellow Gemstone */)
    expect(withCard.length).toBeLessThan(without.length)
    // Without the state nothing is known about the gear: the old list.
    expect(ruleSupplies(worn.character, data)).toEqual(without)
  })
})
