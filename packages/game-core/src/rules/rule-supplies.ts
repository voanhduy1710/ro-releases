import type { GameData } from '../data/game-data.ts'
import { requiredItems } from '../skills/pipeline.ts'
import type { Character } from '../state/types.ts'

/**
 * The plain items a character's rule list uses up: what each skill rule consumes at its level (the skill's
 * catalysts, `requiredItems`) and each item rule's item; a switched-off rule uses nothing. In the order the rules name them, each item once. The
 * restock screen offers these as "what this character's rules use".
 */
export function ruleSupplies(character: Character, data: GameData): number[] {
  const ids = new Set<number>()
  for (const rule of character.skillRules) {
    if (rule.enabled === false) continue
    const action = rule.then
    if (action.kind === 'item') ids.add(action.itemId)
    if (action.kind !== 'skill') continue
    const skill = data.skill(action.skillId)
    if (skill === undefined) continue
    for (const item of requiredItems(skill, action.level)) ids.add(item.itemId)
  }
  return [...ids]
}
