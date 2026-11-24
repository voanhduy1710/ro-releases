import { skillLevel } from '../skills/level.ts'
import type { GameData } from '../data/game-data.ts'
import { ELEMENTS, type WeaponType } from '@ro-idle/game-data'
import { bonusValue, hasBonus, modifierFor, refineBonus } from '../equipment/bonus-set.ts'
import type { Rng } from '../rng.ts'
import { SKILL } from '../skills/ids.ts'
import type { Combatant, CombatantWeapon } from '../state/types.ts'
import { STATUS } from '../statuses/buffs.ts'
import { attackPercentOf,statusWeaponRatioBonus,statusNormalRatioBonus,statusEntry } from '../statuses/registry.ts'
import { rollCritical } from './critical.ts'
import { applyDefense, defenseMode, rollDefense } from './defense.ts'
import { attacksLeftHanded, attacksRightHanded, normalAttackRange, shootsArrows } from './hands.ts'
import type { Hand } from './hands.ts'
import { rollPerfectDodge, rollToHit } from './hit.ts'
import { attackerCardFix, defenderCardFix, elementFix } from './modifiers.ts'
import type { PhysicalAttack } from './modifiers.ts'
import type { SkillUse } from './skill-use.ts'
import {passiveMastery} from '../skills/passives.ts'

export type AttackResult = {
  /** `miss` also covers a hit that ends up doing nothing (an element the target is immune to), as in the reference. */
  outcome: 'hit' | 'critical' | 'miss' | 'perfectDodge'
  /** Right-hand damage, all hits together. */
  damage: number
  /** 2 for a double attack, otherwise 1. */
  hits: number
  /** Damage of the second weapon of a dual wielder, or of a katar's off-hand; 0 otherwise. */
  leftHandDamage: number
  connected?:boolean
  websConsumed?:number
}

export type PhysicalDamageOptions = {
  critical: boolean
  /** Left out for a normal attack. */
  skill?: SkillUse
  /** Hits of a normal attack: 2 for a double attack. A skill brings its own count. */
  hits?: number
  /**
   * True for a skill that failed its hit roll: nothing is rolled and the damage is 0, except for what the
   * reference deals even then (the skill's `flatBonus`, battle.cpp:3706-3724).
   */
  missed?: boolean
}

const BARE_FIST: CombatantWeapon = { atk: 0, level: 0, type: 'Fist', element: 'Neutral', refine: 0 }
/** Without the Assassin's hand masteries a dual wielder's hands do this much (battle.cpp:5046, 5059). */
const DUAL_RIGHT_PERCENT = 50
const DUAL_LEFT_PERCENT = 30
/** A katar's off-hand does 1% of the main hit, + 2% per level of Double Attack (battle.cpp:5036). */
const KATAR_OFF_HAND_PERCENT = 1
/** Magnum Break's after-effect adds this share of a plain attack's damage, as Fire (swordman/magnum.cpp:56). */
const MAGNUM_BONUS_PERCENT = 20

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

/** The elemental fix of one hand's damage: through the Web pass when the target is in a Web, else `elementFix` straight. */
function attributeFix(
  attribute: ((amount: number, element: Combatant['element']) => number) | null,
  amount: number,
  element: Combatant['element'],
  attacker: Combatant,
  defender: Combatant,
  data: GameData
): number {
  return attribute === null ? elementFix(amount, element, defender, data, attacker) : attribute(amount, element)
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
): { right: number; left: number;websConsumed?:number } {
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
    kind: { range: attackRange(attacker, skill, data), type: 'weapon', skill: skill !== undefined && skill.normal!==true },
    ignoreElement: flags.includes('IgnoreElement')
  }
  // battle_attr_fix consumes a Web per Fire pass. Keep that sequence local so numeric damage remains pure.
  const web=statusEntry(defender.statuses,'Spiderweb')
  let webLeft=web===undefined?0:Math.max(1,web[1].vals?.slice(0,3).filter(id=>id>0).length ?? 1),websConsumed=0,attributeTarget=defender
  // Only a target in a Web needs the stateful pass; the common case calls elementFix straight (no closure per blow).
  const attribute=web===undefined?null:(amount:number,element:Combatant['element']):number=>{
    const value=elementFix(amount,element,attributeTarget,data,attacker)
    if(element==='Fire'&&webLeft>0){webLeft--;websConsumed++;if(webLeft===0){const statuses={...defender.statuses};delete statuses[web[0]];attributeTarget={...defender,statuses}}}
    return value
  }

  // Plant-type targets take 1 per hit and none of the maths (battle.cpp:5452, 4951-5017); nothing from a miss.
  const immunities = defender.mobId === null ? undefined : data.mob(defender.mobId)?.immunities
  if (attack.kind.range === 'melee' ? immunities?.melee : immunities?.ranged) {
    if (opts.missed === true) return { right: 0, left: 0 }
    const right = splitHits(1, hits)
    const left = leftHanded && !katar ? 1 : 0
    return {...(right > 1 && left > 0 ? { right: 1, left: 1 } : { right, left }),...(web===undefined?{}:{websConsumed:0})}
  }

  // 1. Base damage, with the critical bonus of gear. Under Magnum Break's after-effect the reference also keeps
  //    the damage a plain attack would do (`basedamage`): for a skill that is a roll of its own, made first
  //    (5456-5461); for a normal attack it is the same roll.
  const watk = isPlayer ? attacker.statuses[STATUS.weaponElement] : undefined
  const fireBonus = watk !== undefined
  const missed = opts.missed === true
  let plain = fireBonus && skill !== undefined && !missed ? baseDamage(attacker, defender, 'right', false, rng, data) : 0
  let right = missed ? 0 : skill?.fixedDamage ?? (skill?.matkBase===true?magicWeaponBase(attacker,defender,rng,data):baseDamage(attacker, defender, 'right', opts.critical && skill?.plainCriticalRoll !== true, rng, data, skill?.usesAmmo === true))
  let left = dualLeft ? baseDamage(attacker, defender, 'left', opts.critical, rng, data) : 0
  if (fireBonus && skill === undefined) plain = right
  // ref: battle.cpp:4228-4231. Pre-renewal Acid Terror ignores DEF but takes the target's VIT defence off its base.
  if (skill?.skillId === 230 && !missed) right -= defender.def2

  const earlyDefense=skill?.defenseBeforeRatio===true?rollDefense(attacker,defender,rng):undefined
  if(earlyDefense!==undefined)right=applyDefense(right,earlyDefense,'reduce')

  // 2. Skill ratio (100% for a normal attack), then gear that raises or lowers this one skill (5465-5489).
  const ratio=((skill?.ratioPercent ?? 100)+(skill?.skillId===368?0:statusWeaponRatioBonus(attacker.statuses))
    // Normal attacks and Auto Counter only (battle.cpp:4435-4440: Poison React's boost).
    +(skill===undefined||skill.skillId===61?statusNormalRatioBonus(attacker.statuses):0))*(skill?.ratioTimes ?? 1)
  if(ratio!==100) right=Math.trunc(right*ratio/100)
  if (skill?.constantAddition !== undefined && !missed)
    right += typeof skill.constantAddition === 'number' ? skill.constantAddition : skill.constantAddition(rng)
  if (skill !== undefined) {
    right = addPercent(right, modifierFor(attacker.bonuses, 'skillDamagePercent', skill.skillId))
    right = addPercent(right, -modifierFor(defender.bonuses, 'damageReductionFromSkill', skill.skillId))
  }
  // Statuses that change attack by a percentage: Provoke on the attacker (`battle_attack_sc_bonus`, 4573-4574).
  // ref: battle.cpp:3393-3418: these skills take no mastery, refine, sphere or attack-percent bonus (Investigate 266, Asura 271).
  const noMastery=skill?.skillId===251||skill?.skillId===480||skill?.skillId===368||skill?.skillId===230||skill?.skillId===266||skill?.skillId===271
  const attackPercent = skill?.skillId===397||noMastery?100:attackPercentOf(attacker)
  if (attackPercent !== 100) {
    right = Math.trunc((right * attackPercent) / 100)
    left = Math.trunc((left * attackPercent) / 100)
    plain = Math.trunc((plain * attackPercent) / 100)
  }

  if (right + left !== 0) {
    // 3. Defence (5625).
    const defense = earlyDefense ?? rollDefense(attacker, defender, rng)
    const modeAttack = { critical: opts.critical, rightHanded, skillIgnoresDefense: flags.includes('IgnoreDefense') }
    const rightMode=defenseMode(attacker, defender, 'right', modeAttack)
    // ref: battle.cpp:4873-4876: a piercing skill turns defence into `factor × (hard + soft)` percent unless ignored.
    if(skill?.pierceFactor!==undefined && rightMode!=='ignore') right=Math.trunc(right*skill.pierceFactor*(defense.hard+defense.soft)/100)
    else if(skill?.defenseBeforeRatio!==true)right = applyDefense(right, defense, rightMode)
    if (dualLeft) left = applyDefense(left, defense, defenseMode(attacker, defender, 'left', modeAttack))
    // The plain attack's number is always reduced the ordinary way (4877, 4882).
    if (fireBonus) plain = applyDefense(plain, defense, 'reduce')

    // 4. Refine attack of the weapon, then the floor: 1 for the right hand, 0 for the left (4903-4912).
    if (isPlayer && !noMastery) {
      right += refineBonus(attacker.bonuses).weaponAtk
      if (dualLeft) left += refineBonus(attacker.bonuses).leftWeaponAtk
      plain += refineBonus(attacker.bonuses).weaponAtk
    }
    if (rightHanded) right = Math.max(right, 1)
    left = Math.max(left, 0)
    plain = Math.max(plain, 1)

    // 5. Mastery damage, to each hand, after the floor of 1 and before the element table
    //    (`battle_calc_attack_masteries`, 3781-3806, called at 4914). The reference floors at 1 once more (4931).
    //    None of the first-job skills is among the few that masteries skip (3393-3418).
    if (isPlayer && skill?.skillId!==397 && !noMastery) {
      const mastery = masteryDamage(attacker, defender, attacker.weapon.type)
      right += mastery
      plain += mastery
      if (dualLeft) left += masteryDamage(attacker, defender, attacker.leftWeapon?.type ?? 'Fist')
      if (rightHanded) right = Math.max(right, 1)
    }
  }

  // ref: battle.cpp:4917-4927; Aura Blade follows defense/mastery and excludes pre-renewal Spiral Pierce.
  const aura=statusEntry(attacker.statuses,'AuraBlade')?.[1]
  if(aura!==undefined && skill?.skillId!==397 && !missed){right+=20*aura.level;if(dualLeft)left+=20*aura.level}

  // 6. Element table (5643, 3645-3703). Normal attacks of monsters, pets and homunculi skip it
  //    (`attack_attr_none: 14`, battle.conf:134). A negative result is cut to 0: `attribute_recover: no`.
  const rightElement = skill?.element ?? attacker.weapon.element
  const skipsTable =
    skill === undefined && (attacker.kind === 'monster' || attacker.kind === 'pet' || attacker.kind === 'homunculus')
  if (!attack.ignoreElement && !skipsTable && (right > 0 || left > 0)) {
    right = attributeFix(attribute, right, rightElement, attacker, defender, data)
    if(skill?.skillId===365)right=attributeFix(attribute,right,'Neutral',attacker,defender,data) // battle.cpp:3693-3698
    if (dualLeft) left = attributeFix(attribute, left, attacker.leftWeapon?.element ?? 'Neutral', attacker, defender, data)
  }
  // ref: battle.cpp:3714-3716 (ATK_ADD): spirit spheres add 3 each to both hands of a player's weapon attack,
  // after the element table and before the floor at 0.
  if (isPlayer && !noMastery) {
    const spheres = skill?.sphereDamage ?? 3 * (attacker.spheres ?? 0)
    if (spheres !== 0) { right += spheres; if (dualLeft) left += spheres }
  }
  // The reference leaves the bare right hand of someone with a weapon in the left hand only unfloored, so it can
  // go below 0 there; that hand then simply does nothing here.
  right = Math.max(right, 0)
  left = Math.max(left, 0)
  // The skill's own flat part, dealt even on a miss; the table is then applied to the whole again (3718-3724).
  if (skill?.flatBonus !== undefined) {
    right = Math.max(attributeFix(attribute, right + skill.flatBonus, rightElement, attacker, defender, data), 0)
  }
  // Enchant Deadly Poison: + val3 % of the right hand, after masteries and before the element bonus below
  // (battle.cpp:3746-3752). Not for skills that ignore the element or the attacker's cards.
  const edp = statusEntry(attacker.statuses, 'Edp')?.[1]
  if (edp !== undefined && !attack.ignoreElement && !flags.includes('IgnoreAtkCard') && (right > 0 || left > 0)) {
    right += Math.trunc((right * (edp.vals?.[2] ?? 50 * (edp.level + 1))) / 100)
  }
  // Watk_Element: the plain attack's number is put through the table as the status's element and its percentage
  // is added (3754-3765): Magnum Break's Fire 20% (vals left empty), Enchant Deadly Poison's Poison 25%
  // (vals [element index in ELEMENTS, percent]). Not for skills that ignore the element or the attacker's cards,
  // nor on a hit that does nothing.
  if (watk !== undefined && !attack.ignoreElement && !flags.includes('IgnoreAtkCard') && (right > 0 || left > 0)) {
    const element = watk.vals !== undefined && watk.vals.length >= 2 ? (ELEMENTS[watk.vals[0]!] ?? 'Fire') : 'Fire'
    const percent = watk.vals !== undefined && watk.vals.length >= 2 ? watk.vals[1]! : MAGNUM_BONUS_PERCENT
    right += Math.trunc((Math.max(attributeFix(attribute, plain, element, attacker, defender, data), 0) * percent) / 100)
  }
  // EXTENSION POINT (stage 5): Star Crumb damage (3709-3712) is added here.
  // ref: battle.cpp:5720-5728. Weaponry Research (+2 per level) and Hilt Binding (+4, not for Cart Revolution)
  // add flat attack after the element table.
  if (isPlayer && rightHanded) {
    const flat = 2 * (attacker.skills?.[107] ?? 0) + (skill?.skillId !== 153 && (attacker.skills?.[105] ?? 0) > 0 ? 4 : 0)
    right += flat
    if (dualLeft) left += flat
  }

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
    const doubleAttack = attacker.skills?.[SKILL.TF_DOUBLE] ?? 0
    left = Math.trunc((right * (KATAR_OFF_HAND_PERCENT + 2 * doubleAttack)) / 100)
  } else if (isPlayer && dualLeft) {
    // Righthand Mastery adds 10% per level to the first hand, Lefthand Mastery to the second (battle.cpp:5043-5065).
    // The reference asks for a Thief-line job here; only those jobs can hold two weapons.
    const rightPercent = DUAL_RIGHT_PERCENT + 10 * (attacker.skills?.[132] ?? 0) // AS_RIGHT
    const leftPercent = DUAL_LEFT_PERCENT + 10 * (attacker.skills?.[133] ?? 0) // AS_LEFT
    if (rightHanded && right !== 0) right = Math.max(Math.trunc((right * rightPercent) / 100), 1)
    if (left !== 0) left = Math.max(Math.trunc((left * leftPercent) / 100), 1)
  }

  // 11. What the target takes (`battle_calc_damage`, 5129-5153 and 1668-2064).
  const bothHit = right !== 0 && left !== 0
  right = damageTaken(right, defender, data)
  left = damageTaken(left, defender, data)
  if (bothHit && right > 1 && left < 1) left = 1

  return { right, left,...(web===undefined?{}:{websConsumed}) }
}

/**
 * One normal attack from start to finish, in the reference's order of rolls (battle.cpp:5424-5450):
 * perfect dodge, double attack, critical, hit, then the damage.
 *
 * A hit whose damage comes to nothing is reported as a miss, as the reference does (battle.cpp:6766).
 *
 * A double attack by someone who knows the Double Attack skill is never a critical (3033-3039), and its hit
 * chance gains one point per level of the skill (3297-3298).
 */
export function resolveNormalAttack(attacker: Combatant, defender: Combatant, rng: Rng, data: GameData): AttackResult {
  if (rollPerfectDodge(defender, rng)) return { outcome: 'perfectDodge', damage: 0, hits: 1, leftHandDamage: 0 }
  const doubleAttack = attacker.skills?.[SKILL.TF_DOUBLE] ?? 0
  const hits = rollDoubleAttack(attacker, doubleAttack, rng) ? 2 : 1
  const doubled = hits === 2
  const critical = doubled && doubleAttack > 0 ? false : rollCritical(attacker, defender, rng)
  const hitChange = doubled && doubleAttack > 0 ? { points: doubleAttack } : undefined
  if (!critical && !rollToHit(attacker, defender, rng, hitChange)) return { outcome: 'miss', damage: 0, hits: 1, leftHandDamage: 0 }
  const { right, left,websConsumed } = physicalDamageByHand(attacker, defender, { critical, hits }, rng, data)
  const effects=websConsumed===undefined?{}:{websConsumed,connected:true}
  if (right + left < 1) return { outcome: 'miss', damage: 0, hits: 1, leftHandDamage: 0,...effects }
  return { outcome: critical ? 'critical' : 'hit', damage: right, hits, leftHandDamage: left,...effects }
}

/**
 * The double attack chance (`battle_calc_multi_attack`, battle.cpp:4311-4330): 5% per level of the Double Attack
 * skill with a dagger in the right hand, or the gear's chance with any weapon in it; the higher of the two counts,
 * they are not added. Nothing is rolled when neither applies.
 */
function rollDoubleAttack(attacker: Combatant, skillLevel: number, rng: Rng): boolean {
  if (attacker.kind !== 'player' || attacker.weapon.type === 'Fist') return false
  const fromSkill = attacker.weapon.type === 'Dagger' ? 5 * skillLevel : 0
  const fromGear = bonusValue(attacker.bonuses, 'doubleAttackPercent')
  // The reference takes the higher of the skill's level-based chance and the gear's whenever either applies.
  const chance = fromSkill > 0 || fromGear > 0 ? Math.max(5 * skillLevel, fromGear) : 0
  return chance > 0 && rng.int(0, 99) < chance
}

/**
 * Damage the attacker's passive skills add for one hand (`battle_addmastery`, battle.cpp:2277-2347, Pre-Renewal):
 * - Demon Bane, against a monster of the Undead element or the Demon race: `level × (base level / 20 + 3)`, cut
 *   to a whole number (2291-2294; `undead_detect_type: 0` makes Undead a matter of element, battle.conf:72).
 * - Sword Mastery with a dagger or one-handed sword, Two-Handed Sword Mastery with a two-handed sword: 4 per
 *   level (2336-2346).
 */
function masteryDamage(attacker: Combatant, defender: Combatant, weaponType: WeaponType): number {
  const skills = attacker.skills
  if (skills === undefined) return 0
  let damage = passiveMastery(attacker,defender,weaponType)
  const demonBane = skills[SKILL.AL_DEMONBANE] ?? 0
  if (demonBane > 0 && defender.kind === 'monster' && (defender.element === 'Undead' || defender.race === 'Demon')) {
    damage += Math.trunc(demonBane * (attacker.level / 20.0 + 3.0))
  }
  if (weaponType === 'Dagger' || weaponType === '1hSword') damage += 4 * (skills[SKILL.SM_SWORD] ?? 0)
  else if (weaponType === '2hSword') damage += 4 * (skills[SKILL.SM_TWOHAND] ?? 0)
  return damage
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
/** battle.cpp:2531-2543,2566-2580,2623-2630: MATK replaces weapon/base ATK, retaining size and weapon extras. */
function magicWeaponBase(attacker:Combatant,defender:Combatant,rng:Rng,data:GameData):number {
  let damage=attacker.matkMin
  if(attacker.matkMax>attacker.matkMin)damage+=rng.int(0,attacker.matkMax-attacker.matkMin-1)
  if(attacker.kind==='player'){
    if(!hasBonus(attacker.bonuses,'ignoreSizePenalty'))damage=Math.trunc(damage*(data.sizeModifier(attacker.weapon.type,defender.size) ?? 100)/100)
    const over=refineBonus(attacker.bonuses).weaponOverRefine
    if(over>0)damage+=rng.int(1,over)
  }
  return damage
}

function baseDamage(
  attacker: Combatant,
  defender: Combatant,
  hand: Hand,
  critical: boolean,
  rng: Rng,
  data: GameData,
  /** A skill that throws ammunition (`sd->state.arrow_atk = require.ammo`, skill.cpp:8345): Venom Knife. */
  ammoSkill = false
): number {
  // ref: battle.cpp:2566-2567. Maximize Power raises the minimum to the maximum (no roll), as for a critical.
  const maximize = statusEntry(attacker.statuses, 'Maximizepower') !== undefined
  if (attacker.kind !== 'player') {
    const min = Math.min(attacker.atkMin, attacker.atkMax)
    return roll(min, attacker.atkMax, critical || maximize, rng) + attacker.baseAtk
  }

  const weapon = hand === 'right' ? attacker.weapon : (attacker.leftWeapon ?? BARE_FIST)
  const shooting = (ammoSkill || shootsArrows(attacker)) && (attacker.weapon.type === 'Bow' || !critical)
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
  let damage = roll(min, max, critical || maximize, rng)

  const arrowAtk = attacker.arrowAtk ?? 0
  if (shooting && arrowAtk > 0) damage += critical ? arrowAtk : rng.int(0, arrowAtk - 1)

  if (!hasBonus(attacker.bonuses, 'ignoreSizePenalty')) {
    // ref: status.cpp:4237-4244; a mounted spear treats Medium as Large for its weapon modifier.
    const size=defender.size==='Medium' && (attacker.skills?.[63] ?? 0)>0 && (weapon.type==='1hSpear'||weapon.type==='2hSpear')?'Large':defender.size
    damage = Math.trunc((damage * (data.sizeModifier(weapon.type, size) ?? 100)) / 100)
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

/** Grand Cross's physical contribution stops after DEF and weapon refine (battle.cpp:6172-6192). */
export function hybridPhysicalDamage(attacker:Combatant,defender:Combatant,rng:Rng,data:GameData):number {
  const base=baseDamage(attacker,defender,'right',false,rng,data)
  return applyDefense(base,rollDefense(attacker,defender,rng),'reduce')+(attacker.kind==='player'?refineBonus(attacker.bonuses).weaponAtk:0)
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
 * Step 11 (`battle_calc_damage`, battle.cpp:1676-1698 and 2046-2051; everything between is statuses of the defender, stage 5):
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
 * is that many cells for a player (`skill_get_range2`, skill.cpp:330-333: `use_weapon_skill_range` is off).
 * Non-players are taken to stand at their own reach (`skillrange_by_distance: 14`), as fights here have no
 * positions.
 *
 * EXTENSION POINT (stage 5): traps and the handful of skills the reference lists by name (battle.cpp:2674-2729).
 */
function attackRange(attacker: Combatant, skill: SkillUse | undefined, data: GameData): 'melee' | 'ranged' {
  if (skill === undefined) return normalAttackRange(attacker)
  if (attacker.kind !== 'player') return attacker.attackRangeCells > 3 ? 'ranged' : 'melee'
  const reach = Math.abs(skillLevel(data.skill(skill.skillId)?.range, skill.level) ?? 0)
  return reach < 4 ? 'melee' : 'ranged'
}

