import type { GameData } from '../data/game-data.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import { distanceCells } from './approach.ts'
import { focusFighter, hasArrived } from './focus.ts'

/**
 * Can this fighter make normal attacks at all? Not a monster without the "can attack" behaviour (plants, eggs,
 * treasure boxes), and not a player whose bow or gun has no ammunition.
 */
export function canAttack(fighter: Combatant, data: GameData): boolean {
  if (fighter.outOfAmmo === true) return false
  if (fighter.kind !== 'monster' || fighter.mobId === null) return true
  return data.mob(fighter.mobId)?.behavior.canAttack !== false
}

/** True for a fighter on the players' side (the list it is in decides, so pets and mercenaries fit later). */
export function isOnPlayerSide(enc: Encounter, fighter: Combatant): boolean {
  return enc.players.includes(fighter)
}

function firstLiving(side: readonly Combatant[]): Combatant | null {
  for (const fighter of side) if (fighter.hp > 0) return fighter
  return null
}

/**
 * The player fighter a monster goes for (stage 4 Task 2, `fight/monster-target.ts`): its `targetId` while that
 * one lives; nobody when it has lost its target. A monster of a fight begun before stage 4 has no `targetId` and
 * goes for the first living player, stage 2's rule.
 */
export function targetOf(enc: Encounter, monster: Combatant): Combatant | null {
  const id = monster.targetId
  if (id === undefined) return firstLiving(enc.players)
  if (id === null) return null
  for (const player of enc.players) if (player.id === id) return player.hp > 0 ? player : null
  return null
}

/**
 * Whom a fighter attacks: every player the party's focus (`focusTarget`, fight/focus.ts), every monster its own
 * target (`targetOf`).
 */
export function pickTarget(enc: Encounter, attacker: Combatant): Combatant | null {
  return isOnPlayerSide(enc, attacker) ? focusFighter(enc) : targetOf(enc, attacker)
}

/**
 * Sets every fighter's `attackersCount` to the number of living enemies that are attacking it at game time `atMs`
 * (default: the fight's `nowMs`), which the Flee and defence penalties read. The reference counts an attacker only
 * once it starts attacking (`target_count`, unit.cpp:2944, `unit_attack_timer_sub`): a monster still walking to its
 * target (farther from it than its own attack range, fight/approach.ts) does not count yet. Called at the start,
 * before every action of the fight (so a walk that has ended counts), after every death and every change of target.
 * Changes the encounter given.
 */
export function countAttackers(enc: Encounter, data: GameData, atMs: number = enc.nowMs): void {
  for (const fighter of enc.players) fighter.attackersCount = 0
  for (const fighter of enc.monsters) fighter.attackersCount = 0
  countSide(enc, enc.players, data, atMs, false)
  countSide(enc, enc.monsters, data, atMs, true)
}

/** `walks`: the side whose fighters walk to their targets (the monsters, fight/approach.ts). */
function countSide(enc: Encounter, side: readonly Combatant[], data: GameData, atMs: number, walks: boolean): void {
  for (const attacker of side) {
    if (attacker.hp <= 0 || !canAttack(attacker, data) || !hasArrived(attacker, atMs)) continue
    const target = pickTarget(enc, attacker)
    if (target === null) continue
    if (walks && !arrived(enc, attacker, atMs, data)) continue
    target.attackersCount++
  }
}

/** True when the monster is within its own attack range of its target at `atMs` (it is attacking, not walking). */
function arrived(enc: Encounter, monster: Combatant, atMs: number, data: GameData): boolean {
  const mob = monster.mobId === null ? undefined : data.mob(monster.mobId)
  return mob === undefined || distanceCells(enc, monster, atMs, data) <= mob.attackRange
}
