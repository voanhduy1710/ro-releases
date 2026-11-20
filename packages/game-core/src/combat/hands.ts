import { shootsAmmo } from '../derive/weapons.ts'
import type { Combatant } from '../state/types.ts'

/** Which hand a damage number belongs to. A dual wielder's normal attack works out one number per hand. */
export type Hand = 'right' | 'left'

/**
 * Does a normal attack use the right hand (`is_attack_right_handed`, battle.cpp:2968)? Always, except for a player
 * holding a weapon in the left hand only. Skills always use the right hand and nothing else.
 */
export function attacksRightHanded(attacker: Combatant): boolean {
  return !(attacker.kind === 'player' && attacker.weapon.type === 'Fist' && attacker.leftWeapon !== null)
}

/**
 * Does a normal attack also work out a left-hand number (`is_attack_left_handed`, battle.cpp:2987)? Yes for a
 * player with a weapon in the left hand only, for a katar, and for anyone whose left weapon has attack.
 */
export function attacksLeftHanded(attacker: Combatant): boolean {
  if (attacker.kind === 'player') {
    if (attacker.weapon.type === 'Fist' && attacker.leftWeapon !== null) return true
    if (attacker.weapon.type === 'Katar') return true
  }
  return (attacker.leftWeapon?.atk ?? 0) > 0
}

/**
 * Is this a player shooting ammunition (`sd->state.arrow_atk`, battle.cpp:7163)? Only by the weapon held: a bow or
 * a gun. Whether there is ammunition left is for the fight engine to check before the attack starts.
 */
export function shootsArrows(attacker: Combatant): boolean {
  return attacker.kind === 'player' && shootsAmmo(attacker.weapon.type)
}

/**
 * Melee or ranged, for a normal attack (`initialize_weapon_data`, battle.cpp:5316; `is_skill_using_arrow`, 2925):
 * a player is ranged when shooting, anything else when its reach is more than 3 cells.
 */
export function normalAttackRange(attacker: Combatant): 'melee' | 'ranged' {
  if (attacker.kind === 'player') return shootsArrows(attacker) ? 'ranged' : 'melee'
  return attacker.attackRangeCells > 3 ? 'ranged' : 'melee'
}
