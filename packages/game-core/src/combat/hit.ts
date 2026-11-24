import { shootsAmmo } from '../derive/weapons.ts'
import { bonusValue } from '../equipment/bonus-set.ts'
import type { Rng } from '../rng.ts'
import type { Combatant } from '../state/types.ts'
import {statusEntry} from '../statuses/registry.ts'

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
 * `change` is what a skill or a double attack does to the chance before the limits (3283-3299): a skill adds a
 * percentage of the chance itself (Bash 5% per level, Magnum Break 10%), a double attack adds Double Attack's
 * level as plain points.
 */
export function hitChance(attacker: Combatant, defender: Combatant, change: HitChange = NO_CHANGE): number {
  let chance = 80 + attacker.hit - fleeUnderAttack(defender)
  if (attacker.kind === 'player' && shootsAmmo(attacker.weapon.type)) chance += bonusValue(attacker.bonuses, 'hit', 'ammo')
  if (change.percent !== undefined) chance += Math.trunc((chance * change.percent) / 100)
  if (change.points !== undefined) chance += change.points
  if(change.skill!==true&&attacker.attackRangeCells>3&&statusEntry(defender.statuses,'Fogwall')!==undefined)chance-=50
  // ref: battle.cpp:3301-3305. Weaponry Research's hidden bonus: + 2% of the chance per level.
  const research = attacker.kind === 'player' ? (attacker.skills?.[107] ?? 0) : 0
  if (research > 0) chance += Math.trunc((chance * 2 * research) / 100)
  return Math.min(Math.max(chance, MIN_HIT_CHANCE), MAX_HIT_CHANCE) + (change.afterCap ?? 0)
}

/**
 * What a skill or a double attack does to the hit chance; see `hitChance`. `afterCap`: points added after the
 * 5..100 limits (Shield Chain's +20, battle.cpp:3314-3315).
 */
export type HitChange = { percent?: number; points?: number; skill?: boolean; always?: boolean; afterCap?: number }

const NO_CHANGE: HitChange = {}

/**
 * Perfect dodge ("lucky dodge"), the very first roll of a normal attack (battle.cpp:5424): `perfectDodge` is in
 * tenths of a percent. Nothing is rolled for a defender who has none (every monster).
 */
export function rollPerfectDodge(defender: Combatant, rng: Rng): boolean {
  return defender.perfectDodge > 0 && rng.int(0, 999) < defender.perfectDodge
}

/**
 * The statuses with an `Opt1` effect in db/pre-re/status.yml other than StoneWait and Burning: a fighter under one
 * cannot dodge, weapon and misc attacks always hit it (battle.cpp:3250, :6602).
 */
const HELPLESS = ['Stone', 'Freeze', 'Stun', 'Sleep', 'Whiteimprison', 'Deepsleep'] as const
export function cannotDodge(defender: Combatant): boolean {
  return HELPLESS.some(name => defender.statuses[name] !== undefined)
}

/**
 * Does an attack that was not perfectly dodged and is not a critical land (battle.cpp:3240-3317)? A "perfect hit"
 * bonus is rolled first and skips the Flee check; then a stoned, frozen, stunned or sleeping defender is hit without a
 * roll; then the hit chance is rolled.
 */
export function rollToHit(attacker: Combatant, defender: Combatant, rng: Rng, change?: HitChange): boolean {
  // The highest `perfectHitPercent` plus every `perfectHitAddPercent` (pc.cpp:4063-4069, status.cpp:4222).
  const perfectHit =
    bonusValue(attacker.bonuses, 'perfectHitPercent') + bonusValue(attacker.bonuses, 'perfectHitAddPercent')
  if (perfectHit > 0 && rng.int(0, 99) < perfectHit) return true
  // ref: battle.cpp:3250-3253. A helpless defender, then a skill that ignores Flee (NK_IGNOREFLEE), is hit outright.
  if (cannotDodge(defender)) return true
  if (change?.always === true) return true
  return rng.int(0, 99) < hitChance(attacker, defender, change)
}

/**
 * Perfect dodge, then the hit roll, for an attack that is not a critical. `resolveNormalAttack` rolls the two
 * apart, because the reference decides double attack and critical in between.
 */
export function rollHit(attacker: Combatant, defender: Combatant, rng: Rng): 'hit' | 'miss' | 'perfectDodge' {
  if (rollPerfectDodge(defender, rng)) return 'perfectDodge'
  return rollToHit(attacker, defender, rng) ? 'hit' : 'miss'
}
