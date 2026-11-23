import type { GameData } from '../data/game-data.ts'
import type { Combatant } from '../state/types.ts'

/**
 * Can this fighter make normal attacks at all? Not a monster without the "can attack" behaviour (plants, eggs,
 * treasure boxes), and not a player whose bow or gun has no ammunition.
 */
export function canAttack(fighter: Combatant, data: GameData): boolean {
  if (fighter.outOfAmmo === true) return false
  if (fighter.kind !== 'monster' || fighter.mobId === null) return true
  return data.mob(fighter.mobId)?.behavior.canAttack !== false
}
