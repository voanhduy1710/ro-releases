import { appliesTo, modifierFor } from '../equipment/bonus-set.ts'
import type { BonusSource } from '../equipment/bonus-homes.ts'
import type { Rng } from '../rng.ts'
import { SKILL } from '../skills/ids.ts'
import { statusEntry } from '../statuses/registry.ts'
import type { Combatant } from '../state/types.ts'
import type { Hand } from './hands.ts'

/** `vit_penalty_count` and `vit_penalty_num` (conf/battle/battle.conf:108, 111); the target must be a player. */
const DEF_PENALTY_FROM = 3
const DEF_PENALTY_PERCENT = 5
/** The count of attackers is capped at `100 / 5 + 2` (battle.cpp:4784). */
const DEF_PENALTY_MAX_ATTACKERS = 22

/** The defender's two defences for one attack, after penalties and with the random part rolled. */
export type DefenseRoll = {
  /** Hard defence: percent taken off, 100 at most. May be negative, which adds damage. */
  hard: number
  /** Soft defence: subtracted after the percentage. */
  soft: number
}

/** What an attack does with the target's defence. */
export type DefenseMode =
  /** Percentage off, then the soft part off. */
  | 'reduce'
  /** Defence does nothing (criticals, ignore-defence gear). */
  | 'ignore'
  /** Defence becomes a damage multiplier (Ice Pick): `damage × (hard + soft) / 100`. */
  | 'pierce'

/**
 * Works out both defences of the target for one attack and rolls the random part of the soft one
 * (`battle_calc_defense_reduction`, battle.cpp:4731-4842 and 4872). One roll serves both hands of a dual wielder.
 *
 * 1. Gear that ignores a percentage of defence by the target's race or class cuts both values (4735-4741).
 * 2. A player attacked by 3 or more enemies loses 5% of both per enemy from the third on; a player's soft defence
 *    is never below 1 (4780-4798).
 * 3. Soft defence, player: `def2×3/10 + rnd(0, max(0, def2²/150 − def2×3/10 − 1)) + def2/2` (4810-4812).
 *    Everyone else: `def2 + rnd(0, (def2/20)² − 1)` (4831-4832).
 * 4. Hard defence above 100 counts as 100 (4872).
 *
 * 5. Divine Protection: against a monster of the Undead element or the Demon race a player's soft defence gains
 *    `(base level / 25 + 3) × skill level`, rounded to the nearest whole number (4816-4818).
 *
 * The buffs that change the defences (Angelus, Provoke) are already in `def` and `def2` of the fighter.
 */
export function rollDefense(attacker: Combatant, defender: Combatant, rng: Rng): DefenseRoll {
  let hard = defender.def
  if(defender.casting!==undefined) hard-=Math.trunc(hard*(defender.casting.defenseReduction ?? 0)/100)
  let soft = defender.def2

  const ignored = Math.min(
    modifierFor(attacker.bonuses, 'ignoreDefPercentVsRace', defender.race) +
      modifierFor(attacker.bonuses, 'ignoreDefPercentVsClass', defender.monsterClass),
    100
  )
  if (ignored !== 0) {
    hard -= Math.trunc((hard * ignored) / 100)
    soft -= Math.trunc((soft * ignored) / 100)
  }

  if (defender.kind === 'player') {
    const attackers = Math.min(defender.attackersCount, DEF_PENALTY_MAX_ATTACKERS)
    if (attackers >= DEF_PENALTY_FROM) {
      const kept = 100 - (attackers - (DEF_PENALTY_FROM - 1)) * DEF_PENALTY_PERCENT
      // ref: battle.cpp:4786-4787: Steel Body keeps its hard defence whatever the number of attackers.
      if (statusEntry(defender.statuses, 'Steelbody') === undefined) hard = Math.trunc((hard * kept) / 100)
      soft = Math.trunc((soft * kept) / 100)
    }
    if (soft < 1) soft = 1
    const steady = Math.trunc((3 * soft) / 10)
    soft = steady + rng.int(0, Math.max(0, Math.trunc((soft * soft) / 150) - steady - 1)) + Math.trunc(soft / 2)
    const protection = defender.skills?.[SKILL.AL_DP] ?? 0
    if (protection > 0 && attacker.kind === 'monster' && (attacker.element === 'Undead' || attacker.race === 'Demon')) {
      soft += Math.trunc((defender.level / 25.0 + 3.0) * protection + 0.5)
    }
  } else {
    const spread = Math.trunc(soft / 20) * Math.trunc(soft / 20)
    soft += spread > 0 ? rng.int(0, spread - 1) : 0
  }

  return { hard: Math.min(hard, 100), soft }
}

/**
 * What the attack of one hand does with defence (`attack_ignores_def`, battle.cpp:3328; `is_attack_piercing`,
 * 3165), Pre-Renewal:
 *
 * - A critical ignores defence. So does a skill flagged to (`skillIgnoresDefense`).
 * - Gear that ignores the defence of the target's race, element or class makes the right hand ignore it. The
 *   same gear on a left-hand weapon is handed to the right hand (`left_cardfix_to_right: yes`, player.conf:20);
 *   it only works for the left hand when there is no right-hand attack.
 * - Otherwise defence-ratio gear (Ice Pick) by race or class makes the hand pierce, with the same hand rule.
 */
export function defenseMode(
  attacker: Combatant,
  defender: Combatant,
  hand: Hand,
  attack: { critical: boolean; rightHanded: boolean; skillIgnoresDefense: boolean }
): DefenseMode {
  if (attack.critical) return 'ignore'
  // The hand's own gear counts for the right hand; the left weapon's rules go to whichever hand this names.
  // No closures here: this runs for every blow (they cost an allocation each, and a `__name` call under esbuild).
  const offHandGoesTo: Hand = attack.rightHanded ? 'right' : 'left'
  const main = hand === 'right'
  const left = hand === offHandGoesTo
  if ((main && ignoresDef(attacker, defender, 'main')) || (left && ignoresDef(attacker, defender, 'leftWeapon')) || attack.skillIgnoresDefense) return 'ignore'
  return (main && piercesDef(attacker, defender, 'main')) || (left && piercesDef(attacker, defender, 'leftWeapon')) ? 'pierce' : 'reduce'
}

function ignoresDef(attacker: Combatant, defender: Combatant, source: BonusSource): boolean {
  return (
    appliesTo(attacker.bonuses, 'ignoreDefVsRace', defender.race, source) ||
    appliesTo(attacker.bonuses, 'ignoreDefVsElement', defender.element, source) ||
    appliesTo(attacker.bonuses, 'ignoreDefVsClass', defender.monsterClass, source)
  )
}

function piercesDef(attacker: Combatant, defender: Combatant, source: BonusSource): boolean {
  return appliesTo(attacker.bonuses, 'defRatioDamageVsRace', defender.race, source) || appliesTo(attacker.bonuses, 'defRatioDamageVsClass', defender.monsterClass, source)
}

/** Applies the rolled defence to one hand's damage (battle.cpp:4873-4881). The result may be 0 or negative. */
export function applyDefense(damage: number, defense: DefenseRoll, mode: DefenseMode): number {
  if (mode === 'ignore') return damage
  if (mode === 'pierce') return Math.trunc((damage * (defense.hard + defense.soft)) / 100)
  return Math.trunc((damage * (100 - defense.hard)) / 100) - defense.soft
}
