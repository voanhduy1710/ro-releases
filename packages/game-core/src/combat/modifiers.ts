import type { Element } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { bonusValue, modifierExactly, modifierFor } from '../equipment/bonus-set.ts'
import type { AttackKind } from '../equipment/bonus-set.ts'
import type { Combatant } from '../state/types.ts'
import type { Hand } from './hands.ts'
import { shootsArrows } from './hands.ts'
import {statusEntry} from '../statuses/registry.ts'

/** What the modifiers need to know about the attack being worked out. */
export type PhysicalAttack = {
  /** Range, type and normal-or-skill, for bonuses that only count for some attacks. */
  kind: AttackKind
  /** The skill ignores the element table and every by-element bonus (`IgnoreElement`). */
  ignoreElement: boolean
}

/**
 * Damage after the element table (`battle_attr_fix`, battle.cpp:527 and 712): `damage × percent / 100`, where the
 * percent is for the attacking element against the defender's element and its level. The percent can be 0 or
 * negative, and so can the result; the caller decides what a negative number means.
 */
export function elementFix(damage: number, attackElement: Element, defender: Combatant, data: GameData,attacker?:Combatant): number {
  // reference/src/map/battle.cpp:531-551: element fields add to damage before the pre-renewal table.
  const field=attackElement==='Fire'?'Volcano':attackElement==='Water'?'Deluge':attackElement==='Wind'?'Violentgale':null
  if(field!==null&&attacker!==undefined){const rate=statusEntry(attacker.statuses,field)?.[1].vals?.[1] ?? 0;damage+=Math.trunc(damage*rate/100)}
  if(attackElement==='Fire'&&statusEntry(defender.statuses,'Spiderweb')!==undefined)damage*=2 // battle.cpp:592-599
  const percent = data.elementModifier(attackElement, defender.element, defender.elementLevel) ?? 100
  return Math.trunc((damage * percent) / 100)
}

/** The gear's bonus against this very monster from one source (none for a fighter that is not a monster). */
function againstMonster(gear: Combatant['bonuses'], defender: Combatant, source: 'main' | 'leftWeapon'): number {
  return defender.mobId === null ? 0 : modifierExactly(gear, 'physicalDamageVsMonster', defender.mobId, source)
}

/** A race, size or class bonus of the main gear plus the same bonus of `source` (the ammo, or the left weapon). */
function withSource(gear: Combatant['bonuses'], kind: 'physicalDamageVsRace' | 'physicalDamageVsSize' | 'physicalDamageVsClass', key: string, source: 'ammo' | 'leftWeapon'): number {
  return modifierFor(gear, kind, key) + modifierFor(gear, kind, key, undefined, source)
}

/**
 * The attacking player's gear and card modifiers for one hand (`battle_calc_cardfix`, `BF_WEAPON`, attacker
 * part: battle.cpp:940-1087). All percentages are multiplied into one rate out of 1000, the fraction cut off after
 * every factor, and the rate is applied to the damage once.
 *
 * Right hand, shooting (bow or gun; 943-970): race, target element, size, race groups, class — each the gear's
 * bonus plus the ammunition's. Left-hand weapons do not come into it.
 *
 * Right hand, melee (1020-1053; `left_cardfix_to_right: yes` adds the left weapon's bonuses to the right hand):
 * target element, race, size, race groups (one factor per group), class.
 *
 * Then for both: the bonus against this very monster (1062), and the melee or ranged damage percentage (1077).
 *
 * Left hand (1068-1083): with `left_cardfix_to_right` its rate is only the left weapon's bonus against this very
 * monster; everything else went to the right hand.
 *
 * EXTENSION POINT (stage 5): Advanced Katar Mastery multiplies the melee rate after `class` (1056).
 */
export function attackerCardFix(
  damage: number,
  attacker: Combatant,
  defender: Combatant,
  hand: Hand,
  attack: PhysicalAttack,
  data: GameData
): number {
  if (damage === 0) return 0
  // No closures here: this runs for every blow (they cost an allocation each, and a `__name` call under esbuild).
  const gear = attacker.bonuses
  if (hand === 'left') return applyRate(damage, scale(1000, 100 + againstMonster(gear, defender, 'leftWeapon')))

  let rate = 1000
  if (shootsArrows(attacker)) {
    rate = scale(rate, 100 + withSource(gear, 'physicalDamageVsRace', defender.race, 'ammo'))
    if (!attack.ignoreElement) {
      rate = scale(
        rate,
        100 +
          modifierFor(gear, 'physicalDamageVsElement', defender.element, attack.kind) +
          modifierFor(gear, 'physicalDamageVsElement', defender.element, undefined, 'ammo')
      )
    }
    rate = scale(rate, 100 + withSource(gear, 'physicalDamageVsSize', defender.size, 'ammo'))
    let groups = 0
    for (const group of raceGroups(defender, data)) groups += modifierExactly(gear, 'damageVsRaceGroup', group)
    rate = scale(rate, 100 + groups)
    rate = scale(rate, 100 + withSource(gear, 'physicalDamageVsClass', defender.monsterClass, 'ammo'))
  } else {
    rate = scale(
      rate,
      100 +
        modifierFor(gear, 'physicalDamageVsElement', defender.element, attack.kind) +
        modifierFor(gear, 'physicalDamageVsElement', defender.element, attack.kind, 'leftWeapon')
    )
    rate = scale(rate, 100 + withSource(gear, 'physicalDamageVsRace', defender.race, 'leftWeapon'))
    rate = scale(rate, 100 + withSource(gear, 'physicalDamageVsSize', defender.size, 'leftWeapon'))
    for (const group of raceGroups(defender, data)) {
      rate = scale(
        rate,
        100 + modifierExactly(gear, 'damageVsRaceGroup', group) + modifierExactly(gear, 'damageVsRaceGroup', group, 'leftWeapon')
      )
    }
    rate = scale(rate, 100 + withSource(gear, 'physicalDamageVsClass', defender.monsterClass, 'leftWeapon'))
  }
  // Advanced Katar Mastery works like a +% damage card with a katar (battle.cpp:1055-1057, pre-renewal).
  const katarMastery = attacker.weapon.type === 'Katar' ? (attacker.skills?.[376] ?? 0) : 0
  if (katarMastery > 0) rate = scale(rate, 100 + 10 + 2 * katarMastery)
  rate = scale(rate, 100 + againstMonster(gear, defender, 'main'))
  rate = scale(
    rate,
    100 + bonusValue(gear, attack.kind.range === 'melee' ? 'meleeDamagePercent' : 'rangedDamagePercent')
  )
  return applyRate(damage, rate)
}

/**
 * The defending player's reductions (`battle_calc_cardfix`, `BF_WEAPON`, target part: battle.cpp:1089-1154), one
 * rate out of 1000 built in this order: the attack's element, the attacker's size, its race groups (summed), its
 * race, its class, this very monster, then the melee or the ranged reduction.
 *
 * The part taken off is what gets cut to a whole number, so a reduction never turns a hit into 0 by itself.
 */
export function defenderCardFix(
  damage: number,
  attacker: Combatant,
  defender: Combatant,
  attackElement: Element,
  attack: PhysicalAttack,
  data: GameData
): number {
  if (damage === 0) return 0
  const gear = defender.bonuses
  let rate = 1000
  if (!attack.ignoreElement) {
    rate = scale(rate, 100 - modifierFor(gear, 'damageReductionFromElement', attackElement, attack.kind))
  }
  rate = scale(rate, 100 - modifierFor(gear, 'damageReductionFromSize', attacker.size))
  let groups = 0
  for (const group of raceGroups(attacker, data)) groups += modifierExactly(gear, 'damageReductionFromRaceGroup', group)
  rate = scale(rate, 100 - groups)
  rate = scale(rate, 100 - modifierFor(gear, 'damageReductionFromRace', attacker.race, attack.kind))
  rate = scale(rate, 100 - modifierFor(gear, 'damageReductionFromClass', attacker.monsterClass))
  if (attacker.mobId !== null) {
    rate = scale(rate, 100 - modifierExactly(gear, 'damageReductionFromMonster', attacker.mobId))
  }
  rate = scale(
    rate,
    100 - bonusValue(gear, attack.kind.range === 'melee' ? 'meleeDamageReduction' : 'rangedDamageReduction')
  )
  return applyRate(damage, rate)
}

/** Extra groups (`Orc`, `Goblin` …) of a monster; players have none (status.cpp:9260). */
export function raceGroups(fighter: Combatant, data: GameData): readonly string[] {
  return fighter.mobId === null ? [] : (data.mob(fighter.mobId)?.raceGroups ?? [])
}

/** One factor of a rate: `rate × percent / 100`, cut to a whole number. */
function scale(rate: number, percent: number): number {
  return Math.trunc((rate * percent) / 100)
}

/**
 * `APPLY_CARDFIX` (battle.cpp:806): `damage − damage × (1000 − rate) / 1000`, where the part taken off (or added)
 * is cut to a whole number and a rate below 0 counts as 0.
 */
function applyRate(damage: number, rate: number): number {
  return damage - Math.trunc((damage * (1000 - Math.max(0, rate))) / 1000)
}
