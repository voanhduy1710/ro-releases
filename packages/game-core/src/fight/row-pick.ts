import type { GameData } from '../data/game-data.ts'
import { rowOf, type Row } from '../skills/area.ts'
import { canBeTargeted } from '../skills/hiding.ts'
import type { Combatant, Encounter, RulePick } from '../state/types.ts'
import { focusFighter, hasArrived } from './focus.ts'
import { targetOf } from './targeting.ts'

/**
 * The stage 5 aims "Tank", "Front row" and "Back row" (stage 5 Task 13, `RuleAction.pick`). There are no cells in a
 * fight here, so the rows are the reach split of `rowOf` (skills/area.ts): a fighter whose reach is at most
 * `frontLineMaxCells` stands in front.
 */

/**
 * The tank: the living member the most living, arrived monsters go for (`targetOf`), the first in party order on a
 * tie. While no monster goes for anyone (a fight that has just begun, between fights) it is the first living
 * front-row member, else the first living member [builder's call; the plan only says "the member most monsters
 * target"].
 */
export function tankOf(enc: Encounter): Combatant | null {
  let best: Combatant | null = null
  let bestCount = 0
  for (const player of enc.players) {
    if (player.hp <= 0) continue
    let count = 0
    for (const monster of enc.monsters) {
      if (monster.hp > 0 && hasArrived(monster, enc.nowMs) && targetOf(enc, monster) === player) count++
    }
    if (count > bestCount) {
      best = player
      bestCount = count
    }
  }
  if (best !== null) return best
  const living = enc.players.filter((player) => player.hp > 0)
  return living.find((player) => rowOf(player) === 'front') ?? living[0] ?? null
}

/** Whether an ally fits the rule's pick: the tank itself, or a member of the named row. Any ally without a pick. */
export function allyPicked(pick: RulePick | undefined, ally: Combatant, enc: Encounter | null): boolean {
  if (pick === undefined) return true
  if (pick === 'tank') return enc !== null && tankOf(enc)?.id === ally.id
  return rowOf(ally) === pickRow(pick)
}

function pickRow(pick: 'frontRow' | 'backRow'): Row {
  return pick === 'frontRow' ? 'front' : 'back'
}

/**
 * The monster a skill aimed at the enemy goes at under a row pick: the party's focus when it stands in that row,
 * else the first living, arrived monster of that row that the caster can target; null when the row is empty (the
 * rule then does not apply). "Tank" means nothing for an enemy, so it keeps the usual target (`fallback`).
 */
export function enemyPicked(
  pick: RulePick | undefined,
  enc: Encounter,
  caster: Combatant,
  area: boolean,
  data: GameData | undefined,
  fallback: () => Combatant | null
): Combatant | null {
  if (pick === undefined || pick === 'tank') return fallback()
  const row = pickRow(pick)
  const fits = (monster: Combatant): boolean =>
    monster.hp > 0 && hasArrived(monster, enc.nowMs) && rowOf(monster) === row && canBeTargeted(enc, caster, monster, area, data)
  const focus = focusFighter(enc)
  if (focus !== null && enc.monsters.includes(focus) && fits(focus)) return focus
  return enc.monsters.find(fits) ?? null
}
