import { shootsAmmo } from '../derive/weapons.ts'
import { bonusValue } from '../equipment/bonus-set.ts'
import type { Rng } from '../rng.ts'
import type { Combatant } from '../state/types.ts'

/** `min_hitrate` and `max_hitrate` (conf/battle/battle.conf:78-79). */
const MIN_HIT_CHANCE = 5
const MAX_HIT_CHANCE = 100
/** `agi_penalty_count` and `agi_penalty_num` (battle.conf:92, 95); `agi_penalty_target: 1` is players only. */
const FLEE_PENALTY_FROM = 3
const FLEE_PENALTY_PERCENT = 10

/**
 * The defender's Flee as a hit roll sees it (battle.cpp:3258-3276): a player attacked by 3 or more enemies loses
 * 10% for the third and every further one, down to 1.
 */
export function fleeUnderAttack(defender: Combatant): number {
  if (defender.kind !== 'player' || defender.attackersCount < FLEE_PENALTY_FROM) return defender.flee
  const lost = (defender.attackersCount - (FLEE_PENALTY_FROM - 1)) * FLEE_PENALTY_PERCENT
  return Math.max(Math.trunc((defender.flee * (100 - lost)) / 100), 1)
}

/**
 * Chance in percent that a normal attack hits (`is_attack_hitting`, battle.cpp:3258-3312):
 * `80 + Hit − Flee`, plus the Hit of the ammunition for a player who shoots, kept within 5 to 100.
 *
 * EXTENSION POINT (stage 3): skills change the chance here, before the limits: the skill's own bonus, Double
 * Attack's +1 per level on a double hit (3297), Weaponry Research's hidden percentage (3304).
 */
export function hitChance(attacker: Combatant, defender: Combatant): number {
  let chance = 80 + attacker.hit - fleeUnderAttack(defender)
  if (attacker.kind === 'player' && shootsAmmo(attacker.weapon.type)) chance += bonusValue(attacker.bonuses, 'hit', 'ammo')
  return Math.min(Math.max(chance, MIN_HIT_CHANCE), MAX_HIT_CHANCE)
}

/**
 * Perfect dodge ("lucky dodge"), the very first roll of a normal attack (battle.cpp:5424): `perfectDodge` is in
 * tenths of a percent. Nothing is rolled for a defender who has none (every monster).
 */
export function rollPerfectDodge(defender: Combatant, rng: Rng): boolean {
  return defender.perfectDodge > 0 && rng.int(0, 999) < defender.perfectDodge
}

/**
 * Does an attack that was not perfectly dodged and is not a critical land (battle.cpp:3240-3317)? A "perfect hit"
 * bonus is rolled first and skips the Flee check; then the hit chance is rolled.
 */
export function rollToHit(attacker: Combatant, defender: Combatant, rng: Rng): boolean {
  // The highest `perfectHitPercent` plus every `perfectHitAddPercent` (pc.cpp:4063-4069, status.cpp:4222).
  const perfectHit =
    bonusValue(attacker.bonuses, 'perfectHitPercent') + bonusValue(attacker.bonuses, 'perfectHitAddPercent')
  if (perfectHit > 0 && rng.int(0, 99) < perfectHit) return true
  return rng.int(0, 99) < hitChance(attacker, defender)
}

/**
 * Perfect dodge, then the hit roll, for an attack that is not a critical. `resolveNormalAttack` rolls the two
 * apart, because the reference decides double attack and critical in between.
 */
export function rollHit(attacker: Combatant, defender: Combatant, rng: Rng): 'hit' | 'miss' | 'perfectDodge' {
  if (rollPerfectDodge(defender, rng)) return 'perfectDodge'
  return rollToHit(attacker, defender, rng) ? 'hit' : 'miss'
}
