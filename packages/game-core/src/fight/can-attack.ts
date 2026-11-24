import type { GameData } from '../data/game-data.ts'
import type { Combatant } from '../state/types.ts'
import { noStatuses, statusEntry } from '../statuses/registry.ts'

/**
 * Can this fighter make normal attacks at all? Not a monster without the "can attack" behaviour (plants, eggs,
 * treasure boxes), and not a player whose bow or gun has no ammunition.
 */
export function canAttack(fighter: Combatant, data: GameData): boolean {
  if (fighter.outOfAmmo === true) return false
  if (noStatuses(fighter.statuses)) return fighter.kind !== 'monster' || fighter.mobId === null || data.mob(fighter.mobId)?.behavior.canAttack !== false
  // Stage 5: Gravitation's caster, a hidden fighter, a dancer (unless Longing), and NoAttack statuses (status.yml).
  if(statusEntry(fighter.statuses,'Gravitation')?.[1].vals?.[1]===1)return false
  if(statusEntry(fighter.statuses,'Hiding')!==undefined) return false
  const dancing=statusEntry(fighter.statuses,'Dancing')?.[1]
  if(dancing!==undefined && (dancing.sourceId===fighter.id || dancing.sourceId==null || statusEntry(fighter.statuses,'Longing')===undefined)) return false
  if (hasNoAttackStatus(fighter.statuses, data)) return false
  if (fighter.kind !== 'monster' || fighter.mobId === null) return true
  return data.mob(fighter.mobId)?.behavior.canAttack !== false
}

/** Per game data, per statuses object (they are replaced, never changed): does any status carry NoAttack (status.yml)? */
const noAttackCache = new WeakMap<GameData, WeakMap<Combatant['statuses'], boolean>>()
function hasNoAttackStatus(statuses: Combatant['statuses'], data: GameData): boolean {
  let byStatuses = noAttackCache.get(data)
  if (byStatuses === undefined) { byStatuses = new WeakMap(); noAttackCache.set(data, byStatuses) }
  let found = byStatuses.get(statuses)
  if (found === undefined) {
    found = Object.keys(statuses).some((name) => data.status(name)?.states.includes('NoAttack'))
    byStatuses.set(statuses, found)
  }
  return found
}
