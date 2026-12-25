import type { FightStep } from '../fight/world.ts'
import { companionSkillLanded, HOMUNCULUS_SKILL } from '../skills/homunculus.ts'
import { beginSkill, finishCast, skillCost, skillProblem } from '../skills/pipeline.ts'
import { hasSkillHandler, skillHandler } from '../skills/registry.ts'
import type { Character, Combatant, RuleAction } from '../state/types.ts'
import { statusEntry } from '../statuses/registry.ts'
import { tuning } from '../tuning.ts'
import { homunculusOf } from './fields.ts'
import { ownerKey } from './ids.ts'
import type { Homunculus } from './types.ts'

/**
 * A homunculus's turn in a fight (stage 6 Task 5): the skill it was casting lands, or it uses one of its learned
 * skills, or it makes a normal attack (fight/step.ts). Its skills go through the stage 5 pipeline with the homunculus
 * as the caster and a stand-in character (`homunculusCaster`).
 *
 * Builder's call, OWNER APPROVED 2026-11-25 as built: the reference leaves the choice to the client's homunculus AI script, so the
 * order here is the builder's. The first learned skill in this order that it wants and can use now is used:
 * 1. Healing Touch, then Chaotic Blessings: when its owner's HP is below `tuning.homunculusHealBelowPercent`.
 * 2. Mental Charge: when its own HP is below that percent.
 * 3. Castling: when a monster is going for its owner.
 * 4. Amistr Bulwark, Blood Lust, Flitting, Accelerated Flight: when it does not have that status.
 * 5. Moonlight, Caprice: at the party's focus target, whenever it can.
 * 6. S.B.R.44, Self-Destruction: only with `tuning.homunculusUsesSacrificeSkills` (both drop intimacy to 1.00).
 * Each is used at its highest learned level. A skill needs more SP than it costs (`status->sp <= sp` fails,
 * skill.cpp:3605-3609), and its items come from the owner's bag (skill.cpp:3561-3564).
 */

const ORDER: readonly number[] = [
  HOMUNCULUS_SKILL.HLIF_HEAL,
  HOMUNCULUS_SKILL.HVAN_CHAOTIC,
  HOMUNCULUS_SKILL.HLIF_CHANGE,
  HOMUNCULUS_SKILL.HAMI_CASTLE,
  HOMUNCULUS_SKILL.HAMI_DEFENCE,
  HOMUNCULUS_SKILL.HAMI_BLOODLUST,
  HOMUNCULUS_SKILL.HFLI_FLEET,
  HOMUNCULUS_SKILL.HFLI_SPEED,
  HOMUNCULUS_SKILL.HFLI_MOON,
  HOMUNCULUS_SKILL.HVAN_CAPRICE,
  HOMUNCULUS_SKILL.HFLI_SBR44,
  HOMUNCULUS_SKILL.HVAN_EXPLOSION
]

type SkillAction = Extract<RuleAction, { kind: 'skill' }>

/**
 * The owner as the pipeline sees a homunculus caster: the homunculus's skills, the owner's bag (its items), no gear,
 * no ammunition, no copied skill and no rule list. Its `homunculus` field is the record the handlers may read.
 */
export function homunculusCaster(owner: Character, h: Homunculus): Character {
  return { ...owner, skills: h.skills, skillRules: [], equipment: {}, ammo: null, copiedSkill: null, homunculus: h }
}

/** True when the homunculus knows a skill it can use in a fight (its next turn after an attack comes early for it). */
export function hasActiveHomunculusSkill(h: Homunculus): boolean {
  return ORDER.some((id) => (h.skills[id] ?? 0) > 0 && skillHandler(id) !== undefined)
}

const percentOf = (fighter: Combatant): number => Math.trunc((fighter.hp * 100) / Math.max(fighter.maxHp, 1))

function wants(step: FightStep, actor: Combatant, skillId: number): boolean {
  const owner = step.enc.players.find((player) => player.id === ownerKey(actor.id))
  switch (skillId) {
    case HOMUNCULUS_SKILL.HLIF_HEAL:
    case HOMUNCULUS_SKILL.HVAN_CHAOTIC:
      return owner !== undefined && owner.hp > 0 && percentOf(owner) < tuning.homunculusHealBelowPercent
    case HOMUNCULUS_SKILL.HLIF_CHANGE:
      return percentOf(actor) < tuning.homunculusHealBelowPercent
    case HOMUNCULUS_SKILL.HAMI_CASTLE:
      return owner !== undefined && owner.hp > 0 && step.enc.monsters.some((monster) => monster.hp > 0 && monster.targetId === owner.id)
    case HOMUNCULUS_SKILL.HFLI_SBR44:
    case HOMUNCULUS_SKILL.HVAN_EXPLOSION:
      return tuning.homunculusUsesSacrificeSkills
    case HOMUNCULUS_SKILL.HFLI_MOON:
    case HOMUNCULUS_SKILL.HVAN_CAPRICE:
      return true
    default: {
      const status = step.data.skill(skillId)?.status ?? null
      return status !== null && statusEntry(actor.statuses, status) === undefined
    }
  }
}

/**
 * True when the companion can use the skill now: the pipeline's checks (`skillProblem`), and more SP than the cost,
 * which a homunculus and a mercenary need (`status->sp <= sp` fails, skill_check_condition_mercenary,
 * skill.cpp:3605-3609). Shared by the homunculus's and the mercenary's turns.
 */
export function companionCanUse(step: FightStep, actor: Combatant, caster: Character, action: SkillAction, allyId: string | null): boolean {
  if (skillProblem(caster, actor, action, step.enc, step.data, step.world?.zeny() ?? 0, allyId) !== null) return false
  const skill = step.data.skill(action.skillId)
  if (skill === undefined) return false
  const cost = skillCost(skill, action.level, actor)
  return !(cost.sp > 0 && actor.sp <= cost.sp)
}

/** The skill the homunculus uses now, or null for a normal attack. */
export function chooseHomunculusSkill(step: FightStep, actor: Combatant, caster: Character, h: Homunculus): SkillAction | null {
  for (const skillId of ORDER) {
    const level = h.skills[skillId] ?? 0
    if (level < 1 || !hasSkillHandler(skillId) || !wants(step, actor, skillId)) continue
    const action: SkillAction = { kind: 'skill', skillId, level }
    if (companionCanUse(step, actor, caster, action, null)) return action
  }
  return null
}

/** After a skill of the companion landed: its skills wait for the delay, its attacks do not (skills/homunculus.ts). */
function holdSkills(actor: Combatant): void {
  const until = companionSkillLanded(actor)
  if (until !== undefined) actor.skillReadyAtMs = Math.max(actor.skillReadyAtMs ?? 0, until)
}

/** A companion's choice of skill: the action, and the ally it goes at (null: itself or the enemy). */
export type CompanionChoice = { action: SkillAction; allyId: string | null }

/**
 * A companion's turn, for the homunculus and the mercenary alike: the cast under way lands, or the skill `choose`
 * picks is begun through the pipeline with `caster` as the stand-in character; `acted` false leaves a normal attack
 * to the fight, coming back early for a skill when `knowsSkills` (as for a member with skills in its list).
 */
export function companionTurn(
  step: FightStep,
  actor: Combatant,
  caster: Character,
  choose: () => CompanionChoice | null,
  knowsSkills: boolean
): { acted: boolean; skills: boolean } {
  if (actor.casting !== undefined) {
    finishCast(step, actor, caster)
    holdSkills(actor)
    return { acted: true, skills: true }
  }
  const choice = choose()
  if (choice === null) return { acted: false, skills: knowsSkills }
  beginSkill(step, actor, caster, choice.action, choice.allyId)
  holdSkills(actor)
  return { acted: true, skills: true }
}

/**
 * The homunculus's turn (`FightWorld.homunculusTurn`): `acted` when a skill was cast or landed; otherwise the fight
 * makes a normal attack, coming back early for a skill when `skills` (as for a member with skills in its list).
 */
export function homunculusTurn(step: FightStep, actor: Combatant): { acted: boolean; skills: boolean } {
  const owner = step.world?.character(ownerKey(actor.id))
  const h = owner === undefined ? null : homunculusOf(owner)
  if (owner === undefined || h === null) return { acted: false, skills: false }
  const caster = homunculusCaster(owner, h)
  return companionTurn(
    step,
    actor,
    caster,
    () => {
      const action = chooseHomunculusSkill(step, actor, caster, h)
      return action === null ? null : { action, allyId: null }
    },
    hasActiveHomunculusSkill(h)
  )
}
