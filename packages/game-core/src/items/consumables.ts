import type { Item } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { evalAmount } from '../equipment/amounts.ts'
import { modifierExactly } from '../equipment/bonus-set.ts'
import type { Rng } from '../rng.ts'
import { SKILL } from '../skills/ids.ts'
import type { Character, Combatant } from '../state/types.ts'

/**
 * Using a carried item. Stage 3 knows the healing effects: `itemHeal` (potions, herbs, food) and `percentHeal`
 * (Yggdrasil Berry and the like). An item with any other effect - a status, a skill cast, a box - cannot be used
 * yet, so that half an item is never used up for nothing.
 */

/** True when using the item does something in this version. */
export function isUsableItem(item: Item): boolean {
  if (item.effects.length === 0 || !item.fullyTranslated) return false
  for (const effect of item.effects) {
    if (effect.when !== undefined || (effect.kind !== 'itemHeal' && effect.kind !== 'percentHeal')) return false
  }
  return true
}

/**
 * HP and SP one use of the item gives this fighter, before the limit of its maximum.
 *
 * `itemHeal` (`pc_itemheal`, reference/src/map/pc.cpp:10695-10745): the rolled amount × a bonus of
 * 100 + 2 × VIT + 10 × Increase HP Recovery level + 5 × Potion Research level percent for HP (INT and Increase SP
 * Recovery for SP), plus the gear bonus for all healing items; then the gear bonus for this one item raises that bonus
 * by its percentage.
 * The result is only taken when it is more than the plain amount (10716-10718).
 *
 * `percentHeal`: that percentage of the maximum, nothing added (`pc_percentheal`).
 *
 * Not here: the bonuses for item groups (the groups are imported, see boxes.ts, but these bonuses are not applied) and for ranked brewers.
 */
export function itemHealing(
  item: Item,
  user: Combatant,
  character: Character,
  rng: Rng,
  data: GameData
): { hp: number; sp: number } {
  let hp = 0
  let sp = 0
  const ctx = { character, data, worn: [], refine: 0 }
  // ref: pc.cpp:10700, 10727. Potion Research (AM_LEARNINGPOTION): + 5% per level to HP and SP from items.
  const potionResearch = (character.skills[227] ?? 0) * 5
  for (const effect of item.effects) {
    if (effect.kind === 'itemHeal') {
      hp += boosted(evalAmount(effect.hp, ctx, rng), 100 + user.stats.vit * 2 + (character.skills[SKILL.SM_RECOVERY] ?? 0) * 10 + potionResearch, item, user)
      // The gear bonuses are for HP from items; the reference keeps separate ones for SP, which the data lacks.
      sp += boosted(evalAmount(effect.sp, ctx, rng), 100 + user.stats.int * 2 + (character.skills[SKILL.MG_SRECOVERY] ?? 0) * 10 + potionResearch, null, user)
    } else if (effect.kind === 'percentHeal') {
      hp += Math.trunc((user.maxHp * evalAmount(effect.hp, ctx, rng)) / 100)
      sp += Math.trunc((user.maxSp * evalAmount(effect.sp, ctx, rng)) / 100)
    }
  }
  return { hp: Math.max(hp, 0), sp: Math.max(sp, 0) }
}

function boosted(amount: number, bonusPercent: number, item: Item | null, user: Combatant): number {
  if (amount <= 0) return 0
  let bonus = bonusPercent
  if (item !== null && user.kind === 'player') {
    bonus += modifierExactly(user.bonuses, 'itemHealPercent', 'All')
    bonus += Math.trunc((bonus * modifierExactly(user.bonuses, 'itemHealPercent', `itemId:${item.id}`)) / 100)
  }
  const raised = Math.trunc((amount * bonus) / 100)
  return bonus !== 100 && raised > amount ? raised : amount
}
