import type { GameData } from '../data/game-data.ts'
import { bonusValue, hasBonus, modifierFor, refineBonus } from '../equipment/bonus-set.ts'
import type { Rng } from '../rng.ts'
import type { Combatant, CombatantWeapon } from '../state/types.ts'
import { rollCritical } from './critical.ts'
import { applyDefense, defenseMode, rollDefense } from './defense.ts'
import { attacksLeftHanded, attacksRightHanded, normalAttackRange, shootsArrows } from './hands.ts'
import type { Hand } from './hands.ts'
import { rollPerfectDodge, rollToHit } from './hit.ts'
import { attackerCardFix, defenderCardFix, elementFix } from './modifiers.ts'
import type { PhysicalAttack } from './modifiers.ts'
import type { SkillUse } from './skill-use.ts'

export type AttackResult = {
  /** `miss` also covers a hit that ends up doing nothing (an element the target is immune to), as in the reference. */
  outcome: 'hit' | 'critical' | 'miss' | 'perfectDodge'
  /** Right-hand damage, all hits together. */
  damage: number
  /** 2 for a double attack, otherwise 1. */
  hits: number
  /** Damage of the second weapon of a dual wielder, or of a katar's off-hand; 0 otherwise. */
  leftHandDamage: number
}

export type PhysicalDamageOptions = {
  critical: boolean
  /** Left out for a normal attack. */
  skill?: SkillUse
  /** Hits of a normal attack: 2 for a double attack. A skill brings its own count. */
  hits?: number
}

const BARE_FIST: CombatantWeapon = { atk: 0, level: 0, type: 'Fist', element: 'Neutral', refine: 0 }
/** Without the Assassin's hand masteries a dual wielder's hands do this much (battle.cpp:5046, 5059). */
const DUAL_RIGHT_PERCENT = 50
const DUAL_LEFT_PERCENT = 30
/** A katar's off-hand does 1% of the main hit, + 2% per level of Double Attack (battle.cpp:5036). */
const KATAR_OFF_HAND_PERCENT = 1

/**
 * Damage of a physical attack that has already been decided to hit: the right-hand number, all hits together.
 * See `physicalDamageByHand` for the rules.
 */
export function physicalDamage(
  attacker: Combatant,
  defender: Combatant,
  opts: PhysicalDamageOptions,
  rng: Rng,
  data: GameData
): number {
  return physicalDamageByHand(attacker, defender, opts, rng, data).right
}

/**
 * Damage of a physical attack that hits, for each hand: `battle_calc_weapon_attack`, Pre-Renewal
 * (reference/src/map/battle.cpp:5387-5792). The steps and their order are written out in
 * docs/formulas/pre-renewal-core.md ("Order of a normal attack"); the step numbers below are the ones used there.
 *
 * The left number is only worked out for a normal attack of a dual wielder or with a katar; skills use the right
 * hand alone.
 */
export function physicalDamageByHand(
  attacker: Combatant,
  defender: Combatant,
  opts: PhysicalDamageOptions,
  rng: Rng,
  data: GameData
): { right: number; left: number } {
  const skill = opts.skill
  const isPlayer = attacker.kind === 'player'
  const katar = isPlayer && attacker.weapon.type === 'Katar'
  const rightHanded = skill !== undefined || attacksRightHanded(attacker)
  const leftHanded = skill === undefined && attacksLeftHanded(attacker)
  // A katar's off-hand number is made from the right-hand one at the end (step 10); nothing else of it survives.
  const dualLeft = leftHanded && !katar
  const hits = skill?.hits ?? opts.hits ?? 1
  const flags = skill === undefined ? [] : (data.skill(skill.skillId)?.damageFlags ?? [])
  const attack: PhysicalAttack = {
    kind: { range: attackRange(attacker, skill, data), type: 'weapon', skill: skill !== undefined },
    ignoreElement: flags.includes('IgnoreElement')
  }

  // Plant-type targets take 1 per hit and none of the maths (battle.cpp:5452, 4951-5017).
  const immunities = defender.mobId === null ? undefined : data.mob(defender.mobId)?.immunities
  if (attack.kind.range === 'melee' ? immunities?.melee : immunities?.ranged) {
    const right = splitHits(1, hits)
    const left = leftHanded && !katar ? 1 : 0
    return right > 1 && left > 0 ? { right: 1, left: 1 } : { right, left }
  }

  // 1. Base damage, with the critical bonus of gear.
  let right = baseDamage(attacker, defender, 'right', opts.critical, rng, data)
  let left = dualLeft ? baseDamage(attacker, defender, 'left', opts.critical, rng, data) : 0

  // 2. Skill ratio (100% for a normal attack), then gear that raises or lowers this one skill (5465-5489).
  if (skill !== undefined) {
    right = Math.trunc((right * skill.ratioPercent) / 100)
    right = addPercent(right, modifierFor(attacker.bonuses, 'skillDamagePercent', skill.skillId))
    right = addPercent(right, -modifierFor(defender.bonuses, 'damageReductionFromSkill', skill.skillId))
  }
  // EXTENSION POINT (stage 3): damage bonuses of statuses go here (`battle_attack_sc_bonus`, 5614).

  if (right + left !== 0) {
    // 3. Defence (5625).
    const defense = rollDefense(attacker, defender, rng)
    const modeOf = (hand: Hand) =>
      defenseMode(attacker, defender, hand, {
        critical: opts.critical,
        rightHanded,
        skillIgnoresDefense: flags.includes('IgnoreDefense')
      })
    right = applyDefense(right, defense, modeOf('right'))
    if (dualLeft) left = applyDefense(left, defense, modeOf('left'))

    // 4. Refine attack of the weapon, then the floor: 1 for the right hand, 0 for the left (4903-4912).
    if (isPlayer) {
      right += refineBonus(attacker.bonuses).weaponAtk
      if (dualLeft) left += refineBonus(attacker.bonuses).leftWeaponAtk
    }
    if (rightHanded) right = Math.max(right, 1)
    left = Math.max(left, 0)

    // 5. EXTENSION POINT (stage 3): mastery damage is added here, to each hand, after the floor of 1 and before
    //    the element table (`battle_calc_attack_masteries`, 4914; `battle_addmastery`, 2277). The reference floors
    //    at 1 once more after it (4931).
  }

  // 6. Element table (5643, 3645-3703). Normal attacks of monsters, pets and homunculi skip it
  //    (`attack_attr_none: 14`, battle.conf:134). A negative result is cut to 0: `attribute_recover: no`.
  const rightElement = skill?.element ?? attacker.weapon.element
  const skipsTable =
    skill === undefined && (attacker.kind === 'monster' || attacker.kind === 'pet' || attacker.kind === 'homunculus')
  if (!attack.ignoreElement && !skipsTable && (right > 0 || left > 0)) {
    right = elementFix(right, rightElement, defender, data)
    if (dualLeft) left = elementFix(left, attacker.leftWeapon?.element ?? 'Neutral', defender, data)
  }
  // The reference leaves the bare right hand of someone with a weapon in the left hand only unfloored, so it can
  // go below 0 there; that hand then simply does nothing here.
  right = Math.max(right, 0)
  left = Math.max(left, 0)
  // EXTENSION POINT (stage 3): Star Crumb and Spirit Sphere damage (3709-3717), then Weaponry Research and Hilt
  // Binding (5723-5728) are added here. They ignore the element table and count even when the attack misses.

  // 7. The attacker's gear and cards (5741).
  if (isPlayer && !flags.includes('IgnoreAtkCard')) {
    right = attackerCardFix(right, attacker, defender, 'right', attack, data)
    if (dualLeft) left = attackerCardFix(left, attacker, defender, 'left', attack, data)
  }

  // 8. The defender's gear and cards (5753). Only players have any, and only a player's attack has a left-hand
  //    number; players never fight players, so the right hand is all there is to reduce.
  if (defender.kind === 'player' && !flags.includes('IgnoreDefCard')) {
    right = defenderCardFix(right, attacker, defender, rightElement, attack, data)
  }

  // 9. Number of hits; only the right hand is multiplied (5768, 4247).
  right = splitHits(right, hits)

  // 10. The two hands of a player (5770, 5027-5075).
  if (katar && skill === undefined) {
    // EXTENSION POINT (stage 3): + 2% per level of Double Attack.
    left = Math.trunc((right * KATAR_OFF_HAND_PERCENT) / 100)
  } else if (isPlayer && dualLeft) {
    // EXTENSION POINT (stage 3): Righthand Mastery adds 10% per level to the first, Lefthand Mastery to the second.
    // The reference asks for a Thief-line job here; only those jobs can hold two weapons.
    if (rightHanded && right !== 0) right = Math.max(Math.trunc((right * DUAL_RIGHT_PERCENT) / 100), 1)
    if (left !== 0) left = Math.max(Math.trunc((left * DUAL_LEFT_PERCENT) / 100), 1)
  }

  // 11. What the target takes (`battle_calc_damage`, 5129-5153 and 1668-2064).
  const bothHit = right !== 0 && left !== 0
  right = damageTaken(right, defender, data)
  left = damageTaken(left, defender, data)
  if (bothHit && right > 1 && left < 1) left = 1

  return { right, left }
}

/**
 * One normal attack from start to finish, in the reference's order of rolls (battle.cpp:5424-5450):
 * perfect dodge, double attack, critical, hit, then the damage.
 *
 * A hit whose damage comes to nothing is reported as a miss, as the reference does (battle.cpp:6766).
 *
 * EXTENSION POINT (stage 3): the Double Attack skill raises the chance (5% per level, the higher of skill and gear
 * counts) and stops the hit from being a critical (battle.cpp:3038, 4311-4330).
 */
export function resolveNormalAttack(attacker: Combatant, defender: Combatant, rng: Rng, data: GameData): AttackResult {
  if (rollPerfectDodge(defender, rng)) return { outcome: 'perfectDodge', damage: 0, hits: 1, leftHandDamage: 0 }
  const hits = rollDoubleAttack(attacker, rng) ? 2 : 1
  const critical = rollCritical(attacker, defender, rng)
  if (!critical && !rollToHit(attacker, defender, rng)) return { outcome: 'miss', damage: 0, hits: 1, leftHandDamage: 0 }
  const { right, left } = physicalDamageByHand(attacker, defender, { critical, hits }, rng, data)
  if (right + left < 1) return { outcome: 'miss', damage: 0, hits: 1, leftHandDamage: 0 }
  return { outcome: critical ? 'critical' : 'hit', damage: right, hits, leftHandDamage: left }
}

/**
 * Gear's double attack chance (`battle_calc_multi_attack`, battle.cpp:4311-4330): a player whose right hand holds
 * a weapon. Nothing is rolled without the bonus.
 */
function rollDoubleAttack(attacker: Combatant, rng: Rng): boolean {
  if (attacker.kind !== 'player' || attacker.weapon.type === 'Fist') return false
  const chance = bonusValue(attacker.bonuses, 'doubleAttackPercent')
  return chance > 0 && rng.int(0, 99) < chance
}

/**
 * Step 1 (`battle_calc_base_damage`, battle.cpp:2515-2635, called from 4138-4228).
 *
 * Monsters and other non-players: a roll from `atkMin` up to but not including `atkMax`, plus base attack.
 *
 * Players, in this order:
 * 1. `max` = the weapon attack of the hand. `min` = DEX, × (80 + 20 × weapon level) / 100 when the hand holds a
 *    weapon, never above `max`. When shooting: `min = min × max / 100`, and `max` is raised to it if it is higher.
 * 2. The roll is `min` up to but not including `max`; a critical takes `max`. (A critical with a gun is worked out
 *    like a melee one, without step 1's shooting part and without step 3: battle.cpp:4162.)
 * 3. When shooting, the arrow's attack: 0 up to but not including it, or all of it on a critical.
 * 4. × the weapon's size modifier for the target's size, unless gear removes the size penalty.
 * 5. + base attack (status attack).
 * 6. + over-refine damage: 1 up to the weapon's over-refine value.
 * 7. On a critical, + the gear's critical damage percentage.
 */
function baseDamage(
  attacker: Combatant,
  defender: Combatant,
  hand: Hand,
  critical: boolean,
  rng: Rng,
  data: GameData
): number {
  if (attacker.kind !== 'player') {
    const min = Math.min(attacker.atkMin, attacker.atkMax)
    return roll(min, attacker.atkMax, critical, rng) + attacker.baseAtk
  }

  const weapon = hand === 'right' ? attacker.weapon : (attacker.leftWeapon ?? BARE_FIST)
  const shooting = shootsArrows(attacker) && (attacker.weapon.type === 'Bow' || !critical)
  let max = weapon.atk
  let min = 0
  if (!critical || shooting) {
    min = attacker.stats.dex
    if (weapon.type !== 'Fist') min = Math.trunc((min * (80 + weapon.level * 20)) / 100)
    min = Math.min(min, max)
    if (shooting) {
      min = Math.trunc((min * max) / 100)
      if (min > max) max = min
    }
  }
  let damage = roll(min, max, critical, rng)

  const arrowAtk = attacker.arrowAtk ?? 0
  if (shooting && arrowAtk > 0) damage += critical ? arrowAtk : rng.int(0, arrowAtk - 1)

  if (!hasBonus(attacker.bonuses, 'ignoreSizePenalty')) {
    damage = Math.trunc((damage * (data.sizeModifier(weapon.type, defender.size) ?? 100)) / 100)
  }

  damage += attacker.baseAtk

  const refine = refineBonus(attacker.bonuses)
  const overRefine = hand === 'right' ? refine.weaponOverRefine : refine.leftWeaponOverRefine
  if (overRefine > 0) damage += rng.int(1, overRefine)

  if (critical) {
    const bonus = bonusValue(attacker.bonuses, 'critDamagePercent')
    if (bonus > 0) damage = addPercent(damage, bonus)
  }
  return damage
}

/** `min` up to but not including `max` (`rnd() % (max − min) + min`); a critical takes `max` (battle.cpp:2570). */
function roll(min: number, max: number, critical: boolean, rng: Rng): number {
  if (critical) return max
  return max > min ? rng.int(min, max - 1) : min
}

/** `ATK_ADDRATE`: adds `percent` of the damage, the added part cut to a whole number. */
function addPercent(damage: number, percent: number): number {
  return damage + Math.trunc((damage * percent) / 100)
}

/**
 * `DAMAGE_DIV_FIX` (battle.cpp:4238): a positive count multiplies the damage; a negative one is a single hit shown
 * as several, so the damage is divided, cut, and multiplied back.
 */
function splitHits(damage: number, hits: number): number {
  if (damage === 0) return 0
  if (hits < 0) return Math.trunc(damage / -hits) * -hits
  return damage * hits
}

/**
 * Step 11 (`battle_calc_damage`, battle.cpp:1676-1698 and 2046-2051; everything between is statuses, stage 3):
 * a player's gear that blocks a percentage of weapon damage, then a monster's "damage taken" percentage, which
 * never brings a hit below 1. A hand left with less than nothing counts as 0.
 */
function damageTaken(damage: number, defender: Combatant, data: GameData): number {
  if (damage <= 0) return 0
  let taken = damage
  if (defender.kind === 'player') {
    const blocked = Math.min(Math.max(bonusValue(defender.bonuses, 'physicalImmunityPercent'), 0), 100)
    taken -= Math.trunc((taken * blocked) / 100)
    if (taken === 0) return 0
  }
  if (defender.kind === 'monster' && defender.mobId !== null) {
    const percent = data.mob(defender.mobId)?.damageTaken ?? 100
    if (percent !== 100) taken = Math.max(Math.trunc((taken * percent) / 100), 1)
  }
  return taken
}

/**
 * Melee or ranged. A normal attack goes by the weapon or the reach (see `normalAttackRange`). A skill goes by its
 * cast range, under 4 cells being melee (`battle_range_type`, battle.cpp:2738-2746); a negative range in the data
 * means the user's own reach plus that many cells less one. Non-players are taken to stand at their own reach
 * (`skillrange_by_distance: 14`), as fights here have no positions.
 *
 * EXTENSION POINT (stage 3): traps and the handful of skills the reference lists by name (battle.cpp:2674-2729).
 */
function attackRange(attacker: Combatant, skill: SkillUse | undefined, data: GameData): 'melee' | 'ranged' {
  if (skill === undefined) return normalAttackRange(attacker)
  if (attacker.kind !== 'player') return attacker.attackRangeCells > 3 ? 'ranged' : 'melee'
  const listed = data.skill(skill.skillId)?.range[skill.level - 1] ?? 0
  const reach = listed < 0 ? attacker.attackRangeCells - listed - 1 : listed
  return reach < 4 ? 'melee' : 'ranged'
}

