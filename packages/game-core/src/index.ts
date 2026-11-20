export { createRng } from './rng.ts'
export type { Rng } from './rng.ts'
export { createGameData } from './data/game-data.ts'
export type { GameData } from './data/game-data.ts'
export * from './state/types.ts'
export type { BonusSet } from './equipment/bonus-set.ts'
export { createCharacter } from './character/create.ts'
export { statRaiseCost, raiseStat } from './character/stat-points.ts'
export { learnSkill } from './character/skill-points.ts'
export { gainExp } from './character/exp.ts'
export type { GainExpResult } from './character/exp.ts'
export { isRuleError } from './character/rule-error.ts'
export { monsterCombatant } from './combat/monster.ts'
export { killExp, deathPenalty } from './rewards/exp.ts'
export { rollDrops, dropChance } from './rewards/drops.ts'
export type { DroppedItem } from './rewards/drops.ts'
export { canWear } from './equipment/wear.ts'
export { collectBonuses } from './equipment/collect.ts'
export { evalAmount } from './equipment/amounts.ts'
export { evalCondition } from './equipment/conditions.ts'
export { effectContext, wornPieces, pieceIn, isTwoHanded, WORN_ORDER } from './equipment/worn.ts'
export type { EffectContext, WornPiece } from './equipment/worn.ts'
export {
  emptyBonusSet,
  addBonus,
  bonusValue,
  hasBonus,
  bonusElement,
  modifierFor,
  modifierExactly,
  appliesTo,
  statBonus,
  bonusRecords,
  refineBonus,
  grantedSkillLevel,
  triggerMatches
} from './equipment/bonus-set.ts'
export type {
  BonusTable,
  RefineBonus,
  ResolvedBonus,
  ResolvedBonusEffect,
  TriggeredModifier,
  AttackKind
} from './equipment/bonus-set.ts'
export type {
  BonusSource,
  TotalKind,
  FlagKind,
  ElementKind,
  KeyedKind,
  RecordKind
} from './equipment/bonus-homes.ts'
export { computeDerived } from './derive/derived.ts'
export type { Derived } from './derive/derived.ts'
export { attackSpeed, MAX_ASPD } from './derive/attack-speed.ts'
export type { AttackSpeed, AttackSpeedInput } from './derive/attack-speed.ts'
export { maxHp, maxSp, withFullHpSp, clampHpSp } from './derive/hp-sp.ts'
export { weightLimit, weightCarried } from './derive/weight.ts'
export { shootsAmmo, usesDexForBaseAttack } from './derive/weapons.ts'
export type { HeldWeapon } from './derive/weapons.ts'
export type { PassiveAdjustments } from './derive/passives.ts'
export type { SkillUse } from './combat/skill-use.ts'
export { magicalDamage } from './combat/magical.ts'
export { toCombatant } from './combat/combatant.ts'
export { hitChance, fleeUnderAttack, rollHit, rollToHit, rollPerfectDodge } from './combat/hit.ts'
export { criticalChance, rollCritical } from './combat/critical.ts'
export { rollDefense, defenseMode, applyDefense } from './combat/defense.ts'
export type { DefenseRoll, DefenseMode } from './combat/defense.ts'
export { elementFix, attackerCardFix, defenderCardFix } from './combat/modifiers.ts'
export type { PhysicalAttack } from './combat/modifiers.ts'
export { physicalDamage, physicalDamageByHand, resolveNormalAttack } from './combat/physical.ts'
export type { AttackResult, PhysicalDamageOptions } from './combat/physical.ts'
