import type { Mob } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { appliesTo, bonusValue, modifierExactly, modifierFor } from '../equipment/bonus-set.ts'
import type { Rng } from '../rng.ts'
import type { Combatant } from '../state/types.ts'
import { magicCardFix } from './magic-cardfix.ts'
import type { SkillUse } from './skill-use.ts'
import {hybridPhysicalDamage} from './physical.ts'
import {elementFix} from './modifiers.ts'

/**
 * Damage of one magic skill use, all its hits together: `battle_calc_magic_attack`, Pre-Renewal path
 * (reference/src/map/battle.cpp:5801-6281). 0 means the spell did nothing (the target's element takes none of it,
 * or its gear took everything off). Never negative: `attribute_recover: no` (battle.conf:75).
 *
 * The order, which is what decides the numbers (every division cuts the fraction off):
 *  1. A target that ignores magic (plants) takes 1, and steps 2-8 are skipped (5828, 5869).
 *  2. Roll MATK: `min + rnd() % (max − min)`, so the maximum itself is never rolled (5969-5973). A skill that
 *     splits its damage divides the roll by the number of targets here (5975-5980).
 *  3. Skill ratio: `× ratio / 100` (5996). A skill with its own base damage (Heal used against Undead) brings
 *     that number in place of steps 2 and 3 (5891-5896).
 *  4. Caster's gear bonus for this skill, then the target's gear reduction against it (6026, 6039).
 *  5. Magic defence: hard MDEF as a percentage, then soft MDEF2 taken off, unless ignored (6031-6036, 6071-6114).
 *  6. At least 1 (6209).
 *  7. Element table: `× modifier / 100`; a modifier below 0 counts as 0 (6238, 511-717).
 *  8. Gear and card modifiers: the caster's, then the target's reductions (6241, 769-936).
 *  9. Hit count (6263, 4238-4257).
 * 10. Final reductions of the target: magic immunity from gear, the monster's damage-taken rate (6267,
 *     1668-2065).
 *
 * Not here, because stage 5 brings them: statuses on either side that change magic damage, and the other skills
 * with their own base damage (Turn Undead, Grand Cross, Fire Pillar's flat part).
 */
export function magicalDamage(
  attacker: Combatant,
  defender: Combatant,
  skill: SkillUse,
  rng: Rng,
  data: GameData
): number {
  const target = defender.mobId === null ? undefined : data.mob(defender.mobId)
  let perHit = target?.immunities.magic === true ? 1 : damageOfOneHit(attacker, defender, skill, rng, data)
  // ref: battle.cpp:6245-6257; Grand Cross applies element twice to enemies, once then half to its caster.
  if(skill.hybridPhysical===true&&target?.immunities.magic!==true)perHit=attacker.id===defender.id?(attacker.kind==='player'?Math.trunc(perHit/2):0):Math.max(0,elementFix(perHit,skill.element,defender,data))
  return finalReductions(applyHitCount(perHit, skill.hits), defender, target)
}

/** Steps 2 to 8. */
function damageOfOneHit(attacker: Combatant, defender: Combatant, skill: SkillUse, rng: Rng, data: GameData): number {
  const flags = data.skill(skill.skillId)?.damageFlags ?? []

  let damage: number
  if (skill.fixedDamage !== undefined) {
    damage = skill.fixedDamage
  } else {
    damage = attacker.matkMin
    if (attacker.matkMax > attacker.matkMin) damage += rng.int(0, attacker.matkMax - attacker.matkMin - 1)
    if (skill.splitAmong !== undefined && skill.splitAmong > 1) damage = Math.trunc(damage / skill.splitAmong)
    if(skill.hybridPhysical!==true)damage = Math.trunc((damage * skill.ratioPercent) / 100)
  }

  damage+=skill.magicFlatBonus ?? 0

  if (attacker.kind === 'player') {
    damage += Math.trunc((damage * modifierExactly(attacker.bonuses, 'skillDamagePercent', skill.skillId)) / 100)
  }
  if (defender.kind === 'player') {
    damage -= Math.trunc((damage * modifierExactly(defender.bonuses, 'damageReductionFromSkill', skill.skillId)) / 100)
  }

  if (!flags.includes('IgnoreDefense') && !ignoresMdef(attacker, defender)) {
    const mdef = defender.mdef - Math.trunc((defender.mdef * mdefIgnoredPercent(attacker, defender)) / 100)
    damage = Math.trunc((damage * (100 - mdef)) / 100) - defender.mdef2
  }
  if(skill.hybridPhysical===true)damage=Math.trunc(Math.max(1,damage+hybridPhysicalDamage(attacker,defender,rng,data))*skill.ratioPercent/100)
  damage = Math.max(damage, 1)

  if (!flags.includes('IgnoreElement')) {
    const modifier = data.elementModifier(skill.element, defender.element, defender.elementLevel) ?? 100
    damage = Math.trunc((damage * Math.max(modifier, 0)) / 100)
  }
  return magicCardFix(damage, attacker, defender, skill, flags, data)
}

/** Gear that makes the caster's magic skip the magic defence of a race altogether (battle.cpp:6031-6036). */
function ignoresMdef(attacker: Combatant, defender: Combatant): boolean {
  return attacker.kind === 'player' && appliesTo(attacker.bonuses, 'ignoreMdefVsRace', defender.race)
}

/** Share of the hard MDEF the caster's gear ignores: by race and by class added together, 0 to 100 (6073-6090). */
function mdefIgnoredPercent(attacker: Combatant, defender: Combatant): number {
  if (attacker.kind !== 'player') return 0
  const percent =
    modifierFor(attacker.bonuses, 'ignoreMdefPercentVsRace', defender.race) +
    modifierFor(attacker.bonuses, 'ignoreMdefPercentVsClass', defender.monsterClass)
  return Math.min(Math.max(percent, 0), 100)
}

/**
 * `DAMAGE_DIV_FIX` (battle.cpp:4238): a positive hit count multiplies the damage; a negative one is a single hit
 * shown as several, so the damage is divided by the count (fraction cut off) and multiplied back. With
 * `skill_min_damage: 0` nothing raises the result to 1 per hit afterwards.
 */
function applyHitCount(damage: number, hits: number): number {
  if (damage === 0) return 0
  return hits < 0 ? Math.trunc(damage / -hits) * -hits : damage * hits
}

/** The parts of `battle_calc_damage` that need no status (battle.cpp:1676, 1691-1698, 2046-2051). */
function finalReductions(damage: number, defender: Combatant, target: Mob | undefined): number {
  if (damage === 0) return 0
  if (defender.kind === 'player') {
    const immunity = Math.min(Math.max(bonusValue(defender.bonuses, 'magicImmunityPercent'), 0), 100)
    return damage - Math.trunc((damage * immunity) / 100)
  }
  if (target !== undefined && target.damageTaken !== 100) {
    return Math.max(Math.trunc((damage * target.damageTaken) / 100), 1)
  }
  return damage
}
