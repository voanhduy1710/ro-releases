import type { GameData } from '../data/game-data.ts'
import { hasBonus } from '../equipment/bonus-set.ts'
import { collectBonuses } from '../equipment/collect.ts'
import { gemstoneNeed, requiredItems } from '../skills/pipeline.ts'
import type { Character, GameState } from '../state/types.ts'

/**
 * The plain items a character's rule list uses up: what each skill rule consumes at its level (the skill's
 * catalysts, `requiredItems`) and each item rule's item; a switched-off rule uses nothing. In the order the rules name them, each item once. The
 * restock screen offers these as "what this character's rules use".
 *
 * With the game `state` the worn gear is read, and gemstones are left out when it makes them free (a Mistress card,
 * skill.cpp:9936-9949; Abracadabra and Ganbantein still need one). Into the Abyss is a fight status, so it cannot be
 * known here.
 */
export function ruleSupplies(character: Character, data: GameData, state?: GameState): number[] {
  const freeGems = state !== undefined && hasBonus(collectBonuses(character, state, data), 'noGemstones')
  const ids = new Set<number>()
  for (const rule of character.skillRules) {
    if (rule.enabled === false) continue
    const action = rule.then
    if (action.kind === 'item') ids.add(action.itemId)
    if (action.kind !== 'skill') continue
    const skill = data.skill(action.skillId)
    if (skill === undefined) continue
    for (const item of requiredItems(skill, action.level)) if (gemstoneNeed(freeGems, skill, item.itemId, item.amount) > 0) ids.add(item.itemId)
  }
  return [...ids]
}
