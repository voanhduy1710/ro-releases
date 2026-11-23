import type { Item } from '@ro-idle/game-data'

/** Skill id of Resurrection (`ALL_RESURRECTION`, reference/db/pre-re/skill_db.yml), which the Yggdrasil Leaf casts. */
export const ALL_RESURRECTION = 54

/** Share of the maximum HP Resurrection gives back at each level (resurrection.cpp:47-52): 10, 30, 50, 80%. */
const RESURRECTION_HP_PERCENT = [10, 30, 50, 80]

/**
 * The HP percent a reviving item gives a dead ally, or 0 for any other item. A reviving item is one whose whole
 * script is a cast of Resurrection: the Yggdrasil Leaf (610, `itemskill "ALL_RESURRECTION",1;`) gives 10%.
 */
export function revivePercent(item: Item): number {
  if (!item.fullyTranslated || item.effects.length !== 1) return 0
  const effect = item.effects[0]
  if (effect === undefined || effect.when !== undefined || effect.kind !== 'castSkill' || effect.skillId !== ALL_RESURRECTION) return 0
  // A level that is not a plain number (a script expression) is not a reviving item this version can use.
  if (typeof effect.level !== 'number') return 0
  return RESURRECTION_HP_PERCENT[Math.min(Math.max(effect.level, 1), RESURRECTION_HP_PERCENT.length) - 1] ?? 0
}
