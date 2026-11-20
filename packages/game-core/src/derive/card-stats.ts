import type { Stat } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { evalAmount } from '../equipment/amounts.ts'
import { evalCondition } from '../equipment/conditions.ts'
import type { EffectContext, WornPiece } from '../equipment/worn.ts'
import { createRng } from '../rng.ts'
import type { Character } from '../state/types.ts'

/**
 * How much of one stat the cards in the worn gear give.
 *
 * Max HP and SP need it: the reference adds one point per VIT / INT that equipment and combos give, but not per
 * point from cards (`param_equip` against `param_bonus`, reference/src/map/status.cpp:4093-4094, 3534, 3585), and
 * the `BonusSet` keeps the two together. Equipment's share is the set's total minus this.
 *
 * No card in the data rolls a random stat amount; if one ever does, its roll here would not be the one
 * `collectBonuses` made.
 */
export function cardStatBonus(stat: Stat, character: Character, worn: readonly WornPiece[], data: GameData): number {
  const rng = createRng(0)
  let total = 0
  for (const w of worn) {
    if (w.source === 'ammo') continue
    const ctx: EffectContext = { character, data, worn, refine: w.piece.refine }
    for (const card of w.cards) {
      for (const effect of card.effects) {
        const counts = effect.kind === 'allStats' || (effect.kind === 'stat' && effect.stat === stat)
        if (!counts || (effect.when !== undefined && !evalCondition(effect.when, ctx, rng))) continue
        total += evalAmount(effect.value, ctx, rng)
      }
    }
  }
  return total
}
