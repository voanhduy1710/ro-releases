import { shootsAmmo } from '../derive/weapons.ts'
import { bonusValue, modifierFor } from '../equipment/bonus-set.ts'
import type { Rng } from '../rng.ts'
import type { Combatant } from '../state/types.ts'

/**
 * Chance of a critical normal attack in tenths of a percent, 0 to 1000 (`is_attack_critical`,
 * battle.cpp:3028-3152).
 *
 * - The attacker's `critical`, plus for a player the gear's critical against the target's race, plus — only when
 *   shooting — the ammunition's critical and the "ranged critical" bonuses. Gear counts in percent, hence × 10.
 * - Minus the target's LUK × 2; × 3 when something that is not a player attacks a player (3061).
 * - A player's `critDefense` gear then takes its percentage off (3150).
 *
 * A fighter whose `critical` is 0 (every monster: `enable_critical: 17` is players and mercenaries) never crits.
 *
 * Skills are never critical unless flagged for it, and none of the first-job skills is; the skill pipeline does
 * not roll for them.
 *
 * EXTENSION POINT (stage 5): doubled against a sleeping target (3063).
 */
export function criticalChance(attacker: Combatant, defender: Combatant, skill?: { bonus: number }): number {
  if (attacker.critical === 0) return 0
  let chance = attacker.critical
  if (attacker.kind === 'player') {
    const gear = attacker.bonuses
    chance += modifierFor(gear, 'critVsRace', defender.race) * 10
    // battle.cpp:3047: ammunition critical counts for normal attacks only (`!skill_id`).
    if (skill === undefined && shootsAmmo(attacker.weapon.type)) {
      chance +=
        (bonusValue(gear, 'crit', 'ammo') + bonusValue(gear, 'critRanged', 'ammo') + bonusValue(gear, 'critRanged')) * 10
    }
  }
  const defenderIsPlayer = defender.kind === 'player'
  chance -= defender.stats.luk * (attacker.kind !== 'player' && defenderIsPlayer ? 3 : 2)
  if (defender.statuses.Sleep !== undefined) chance *= 2 // ref: battle.cpp:3063, before crit-defense gear.
  if (skill !== undefined) chance += skill.bonus // ref: battle.cpp:3065-3147, the per-skill switch (Sharp Shooting +200).
  if (defenderIsPlayer) {
    const resisted = bonusValue(defender.bonuses, 'critDefense')
    if (resisted !== 0) chance = Math.trunc((chance * (100 - resisted)) / 100)
  }
  return Math.min(Math.max(chance, 0), 1000)
}

/** Rolls the critical. Nothing is rolled for an attacker that cannot crit at all (battle.cpp:3030). */
export function rollCritical(attacker: Combatant, defender: Combatant, rng: Rng): boolean {
  if (attacker.critical === 0) return false
  return rng.int(0, 999) < criticalChance(attacker, defender)
}
