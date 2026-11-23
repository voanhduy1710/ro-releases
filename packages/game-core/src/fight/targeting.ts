import type { GameData } from '../data/game-data.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import { canBeTargeted } from '../skills/hiding.ts'
import { statusEntry } from '../statuses/registry.ts'

/**
 * Can this fighter make normal attacks at all? Not a monster without the "can attack" behaviour (plants, eggs,
 * treasure boxes), and not a player whose bow or gun has no ammunition.
 */
export function canAttack(fighter: Combatant, data: GameData): boolean {
  if (fighter.outOfAmmo === true) return false
  if(statusEntry(fighter.statuses,'Gravitation')?.[1].vals?.[1]===1)return false
  if(statusEntry(fighter.statuses,'Hiding')!==undefined) return false
  const dancing=statusEntry(fighter.statuses,'Dancing')?.[1]
  if(dancing!==undefined && (dancing.sourceId===fighter.id || dancing.sourceId==null || statusEntry(fighter.statuses,'Longing')===undefined)) return false
  if (Object.keys(fighter.statuses).some((name)=>data.status(name)?.states.includes('NoAttack'))) return false
  if (fighter.kind !== 'monster' || fighter.mobId === null) return true
  return data.mob(fighter.mobId)?.behavior.canAttack !== false
}

/** True for a fighter on the players' side (the list it is in decides, so pets and mercenaries fit later). */
export function isOnPlayerSide(enc: Encounter, fighter: Combatant): boolean {
  return enc.players.includes(fighter)
}

/**
 * Whom a fighter attacks. Stage 2's rule: every player the first living monster, every monster the first living
 * player. Stage 4 Task 2 replaces this with party targeting and the monsters' own target choice.
 */
export function pickTarget(enc: Encounter, attacker: Combatant, data?:GameData, area=false): Combatant | null {
  return (isOnPlayerSide(enc, attacker) ? enc.monsters : enc.players).find(target=>canBeTargeted(enc,attacker,target,area,data)) ?? null
}

/**
 * Sets every fighter's `attackersCount` to the number of living enemies that are attacking it now, which the
 * Flee and defence penalties read. Called at the start and after every death. Changes the encounter given.
 */
export function countAttackers(enc: Encounter, data: GameData): void {
  for (const fighter of enc.players) fighter.attackersCount = 0
  for (const fighter of enc.monsters) fighter.attackersCount = 0
  countSide(enc, enc.players, data)
  countSide(enc, enc.monsters, data)
}

function countSide(enc: Encounter, side: readonly Combatant[], data: GameData): void {
  for (const attacker of side) {
    if (attacker.hp <= 0 || !canAttack(attacker, data)) continue
    const target = pickTarget(enc, attacker, data)
    if (target !== null) target.attackersCount++
  }
}
