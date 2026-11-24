import { skillLevel } from '../skills/level.ts'
import type { Skill } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { bonusValue, modifierExactly, modifierFor } from '../equipment/bonus-set.ts'
import type { AttackKind } from '../equipment/bonus-set.ts'
import type { Combatant } from '../state/types.ts'
import type { SkillUse } from './skill-use.ts'

/**
 * Gear and card modifiers of a magic attack: `battle_calc_cardfix` with `BF_MAGIC`, Pre-Renewal branch
 * (reference/src/map/battle.cpp:769-936).
 *
 * Each side multiplies its percentages into one rate out of 1000, cutting the fraction off after every factor,
 * and the rate is then applied to the damage once (`APPLY_CARDFIX`, battle.cpp:806). The attacker's rate is
 * applied first, the defender's to the result. Only players have gear, so a side that is not a player is skipped.
 */
export function magicCardFix(
  damage: number,
  attacker: Combatant,
  defender: Combatant,
  skill: SkillUse,
  flags: Skill['damageFlags'],
  data: GameData
): number {
  if (damage === 0) return 0
  let result = damage
  if (attacker.kind === 'player' && !flags.includes('IgnoreAtkCard')) {
    result = applyRate(result, attackerRate(attacker, defender, skill, flags))
  }
  if (defender.kind === 'player' && !flags.includes('IgnoreDefCard')) {
    result = applyRate(result, defenderRate(attacker, defender, skill, flags, data))
  }
  return result
}

/** `damage − damage × (1000 − rate) / 1000`: the part taken off (or added) is what gets cut to a whole number. */
function applyRate(damage: number, rate: number): number {
  return damage - Math.trunc((damage * (1000 - Math.max(0, rate))) / 1000)
}

function scale(rate: number, percent: number): number {
  return Math.trunc((rate * percent) / 100)
}

/** The caster's bonuses, in the reference's order: race, target element, spell element, size, class (853-860). */
function attackerRate(attacker: Combatant, defender: Combatant, skill: SkillUse, flags: Skill['damageFlags']): number {
  const gear = attacker.bonuses
  let rate = scale(1000, 100 + modifierFor(gear, 'magicDamageVsRace', defender.race))
  if (!flags.includes('IgnoreElement')) {
    rate = scale(rate, 100 + modifierFor(gear, 'magicDamageVsElement', defender.element))
    rate = scale(rate, 100 + modifierFor(gear, 'magicElementDamagePercent', skill.element))
  }
  rate = scale(rate, 100 + modifierFor(gear, 'magicDamageVsSize', defender.size))
  rate = scale(rate, 100 + modifierFor(gear, 'magicDamageVsClass', defender.monsterClass))
  return rate
}

/**
 * The target's reductions, in the reference's order: spell element, caster's size, race group, race, class,
 * melee or ranged, magic (875-930). The melee and ranged reductions do count against magic in Pre-Renewal (924).
 */
function defenderRate(
  attacker: Combatant,
  defender: Combatant,
  skill: SkillUse,
  flags: Skill['damageFlags'],
  data: GameData
): number {
  const gear = defender.bonuses
  const attack = attackKind(attacker, skill, data)
  let rate = 1000
  if (!flags.includes('IgnoreElement')) {
    rate = scale(rate, 100 - modifierFor(gear, 'damageReductionFromElement', skill.element, attack))
  }
  rate = scale(rate, 100 - modifierFor(gear, 'damageReductionFromSize', attacker.size))
  let fromGroups = 0
  for (const group of raceGroupsOf(attacker, data)) {
    fromGroups += modifierExactly(gear, 'damageReductionFromRaceGroup', group)
  }
  rate = scale(rate, 100 - fromGroups)
  rate = scale(rate, 100 - modifierFor(gear, 'damageReductionFromRace', attacker.race, attack))
  rate = scale(rate, 100 - modifierFor(gear, 'damageReductionFromClass', attacker.monsterClass))
  if (attack.range === 'melee') rate = scale(rate, 100 - bonusValue(gear, 'meleeDamageReduction'))
  else rate = scale(rate, 100 - bonusValue(gear, 'rangedDamageReduction'))
  return scale(rate, 100 - bonusValue(gear, 'magicDamageReduction'))
}

/**
 * What the attack counts as for reductions that only work against some attacks (`bonus3 bSubEle / bSubRace`).
 *
 * - A monster's spell counts as a physical attack here, not a magical one: `cardfix_monster_physical: yes`
 *   (items.conf:144, battle.cpp:800-803).
 * - Melee or ranged (`battle_range_type`, battle.cpp:2671-2747): for a player, by the skill's cast range (under 4
 *   cells is melee). For everyone else the reference goes by the distance to the target (`skillrange_by_distance:
 *   14`, 3 cells or less is melee); fights here have no positions, so the fighter is taken to stand at its own
 *   attack range.
 */
function attackKind(attacker: Combatant, skill: SkillUse, data: GameData): AttackKind {
  const reach =
    attacker.kind === 'player'
      ? Math.min(Math.abs(skillLevel(data.skill(skill.skillId)?.range, skill.level) ?? 0), 14)
      : attacker.attackRangeCells
  return {
    range: reach <= 3 ? 'melee' : 'ranged',
    type: attacker.kind === 'monster' ? 'weapon' : 'magic',
    skill: true
  }
}

/** Extra groups (`Orc`, `Goblin` …) of a monster; players have none (status.cpp:9260). */
function raceGroupsOf(fighter: Combatant, data: GameData): readonly string[] {
  return fighter.mobId === null ? [] : (data.mob(fighter.mobId)?.raceGroups ?? [])
}
