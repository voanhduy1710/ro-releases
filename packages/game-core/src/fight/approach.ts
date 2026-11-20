import type { Mob } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { firstActionAt } from './schedule.ts'
import { canAttack } from './targeting.ts'

/**
 * Positions are abstract (design 6.2): a fight has no map, only a distance. It starts with the monster as far
 * away as the character's longest reach (`Encounter.engageCells`), and a monster that walks closes that distance
 * at its real walk speed until its own attack reaches. So an archer or a caster gets free time before a melee
 * monster arrives, and a monster that cannot move never arrives at all.
 */

/**
 * How long the monster needs from the start of a fight until its attack reaches a target standing
 * `targetRangeCells` away: `max(0, min(range, ENGAGE_MAX_CELLS) − its attack range) × its walk speed`.
 * `Infinity` for a monster that cannot move and does not reach from where it stands.
 */
export function approachMs(mob: Mob, targetRangeCells: number): number {
  const cells = Math.max(0, Math.min(targetRangeCells, tuning.engageMaxCells) - mob.attackRange)
  if (cells === 0) return 0
  return mob.behavior.canMove ? cells * mob.walkSpeed : Infinity
}

/** Cells between the players and a monster at `nowMs`. 0 once the fight is at close quarters. */
export function distanceCells(enc: Encounter, monster: Combatant, nowMs: number, data: GameData): number {
  const start = enc.engageCells
  if (start === undefined) return 0
  const mob = monster.mobId === null ? undefined : data.mob(monster.mobId)
  if (mob === undefined || !mob.behavior.canMove || mob.walkSpeed <= 0) return start
  const walked = Math.floor((nowMs - enc.startedAtMs) / mob.walkSpeed)
  return Math.max(Math.min(mob.attackRange, start), start - walked)
}

/** True when something with this reach can be used on the monster now. */
export function inReach(enc: Encounter, monster: Combatant, reachCells: number, nowMs: number, data: GameData): boolean {
  return reachCells >= distanceCells(enc, monster, nowMs, data)
}

/**
 * The game time at which the monster will have walked into `reachCells`, or null when it never will (it cannot
 * move, or it stops farther away because its own attack reaches from there).
 */
export function inReachAt(enc: Encounter, monster: Combatant, reachCells: number, data: GameData): number | null {
  const start = enc.engageCells
  if (start === undefined || reachCells >= start) return enc.startedAtMs
  const mob = monster.mobId === null ? undefined : data.mob(monster.mobId)
  if (mob === undefined || !mob.behavior.canMove || mob.walkSpeed <= 0 || reachCells < mob.attackRange) return null
  return enc.startedAtMs + (start - reachCells) * mob.walkSpeed
}

/**
 * The players walk up to the monsters instead of waiting: from `arriveAtMs` on the fight is at close quarters,
 * everything reaches, and a monster that was out of its own reach starts to attack. Changes the encounter given.
 */
export function closeIn(enc: Encounter, arriveAtMs: number, data: GameData): void {
  delete enc.engageCells
  for (const monster of enc.monsters) {
    if (monster.hp > 0 && enc.next[monster.id] === undefined && canAttack(monster, data)) {
      enc.next[monster.id] = firstActionAt(monster, arriveAtMs)
    }
  }
}
