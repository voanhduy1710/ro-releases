import type { Skill } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { GameEvent } from '../fight/events.ts'
import type { FightStep, FightWorld } from '../fight/world.ts'
import type { Rng } from '../rng.ts'
import type { Character, Combatant, Encounter } from '../state/types.ts'

/**
 * What a skill handler is given (contract A9). `caster` and `target` are the fighters inside `enc`, which is the
 * engine's own copy: a handler changes them through the helpers of `skills/pipeline.ts`. `target` is the caster
 * itself for a skill aimed at oneself. The cost has been paid and the cast is over when `use` runs.
 */
export type SkillContext = {
  enc: Encounter
  data: GameData
  rng: Rng
  caster: Combatant
  target: Combatant | null
  skill: Skill
  level: number
  nowMs: number
  emit(event: GameEvent): void
  /** The action this use is part of; the pipeline's helpers need it. */
  step: FightStep
  /** Refund an item cost already paid by this cast; absent in contexts that paid none. */
  refundItem?(itemId:number,amount:number):void
  autocast?:boolean
  repeated?:boolean
  selectedSkillId?:number
  /** Spirit spheres this use paid (Finger Offensive hits once per sphere); absent when none were paid. */
  spheresPaid?:number
  /** End times of the timed spheres among those paid, soonest first (to give them back unchanged). */
  spheresPaidEndsAtMs?:number[]
}

/** The behaviour of one active skill, registered under its id (contract A5). */
export type SkillHandler = {
  use(ctx: SkillContext): void
  /**
   * Left out: the skill can be aimed at anyone it is aimed at. Heal says no to a living enemy that is not Undead.
   * `enc` lets a skill look at the rest of the fight (Resurrection needs a fallen member); `level`, the chosen
   * `selectedSkillId` (Auto Spell) and `data` (monster immunities) come after it, then the caster's character and
   * the world outside the fight (what a target wears: Chemical Protection). Without a world the answer is yes.
   */
  usableOn?(caster: Combatant, target: Combatant, enc?: Encounter, level?: number, selectedSkillId?: number, data?: GameData, character?: Character, world?: FightWorld): boolean
  /** Spheres this use needs and pays, from the listed cost (skill_get_requirement, skill.cpp:9986-10019). */
  sphereCost?(caster: Combatant, level: number, listed: number): number
  /** The cast after DEX and gear, before statuses (unit.cpp:2380-2393); 0 casts at once. */
  /**
   * The skill's own change to the cast time after `skill_castfix` (unit.cpp:2373-2460); a negative result is a forced
   * instant cast (`casttime = -1`), for which `skill_castfix_sc` returns first (skill.cpp:10207-10208).
   */
  castMs?(caster: Combatant, level: number, ms: number): number
  /** The after-cast delay before gear and Bragi, from the listed one (skill_delayfix, skill.cpp:10401-10413). */
  delayMs?(caster: Combatant, level: number, listed: number): number
  /** The cast was cut off when it came to land (skill_castend_id's "Skill failed" path, skill.cpp:5187); nothing was paid. */
  castFailed?(step: FightStep, caster: Combatant, skill: Skill, level: number): void
  /** The skill may be aimed at a fallen ally (Resurrection); every other skill aimed at an ally needs a living one. */
  fallenAllies?: true
}

const active = new Map<number, SkillHandler>()
const passive = new Set<number>()

/** Adds an active skill. Stage 5 registers the other jobs' skills the same way. */
export function registerSkill(skillId: number, handler: SkillHandler): void {
  active.set(skillId, handler)
}

/**
 * Marks a passive skill as handled: its effect lives in the rules that read `skills` (`derive/passives.ts`,
 * `combat/physical.ts`, `rules/rest.ts`, the shop prices), not in a handler.
 */
export function registerPassive(skillId: number): void {
  passive.add(skillId)
}

/** True when the skill does something in this version, as an active or as a passive skill. The UI offers no other. */
export function hasSkillHandler(skillId: number): boolean {
  return active.has(skillId) || passive.has(skillId)
}

/** True when the skill can be used in a fight, so by a rule: Call Homunculus and Upgrade Weapon are in this version, but work outside fights. */
export function hasActiveSkill(skillId: number): boolean {
  return active.has(skillId)
}

/** The handler of an active skill; undefined for passive skills and for skills not in this version. */
export function skillHandler(skillId: number): SkillHandler | undefined {
  return active.get(skillId)
}
