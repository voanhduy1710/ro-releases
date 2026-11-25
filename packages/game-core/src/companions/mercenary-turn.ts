import type { Mercenary as MercenaryRow } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { pickTarget } from '../fight/targeting.ts'
import type { FightStep } from '../fight/world.ts'
import { isHidden } from '../skills/hiding.ts'
import { MERCENARY_CURES, MERCENARY_SKILL as M } from '../skills/mercenary-ids.ts'
import { hasSkillHandler, skillHandler } from '../skills/registry.ts'
import { bossRefuses, hasStatus } from '../statuses/engine.ts'
import type { Character, Combatant, RuleAction } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { mercenarySkills } from './combatant.ts'
import { mercenaryOf } from './fields.ts'
import { companionCanUse, companionTurn } from './homunculus-turn.ts'
import type { CompanionChoice } from './homunculus-turn.ts'
import { ownerKey } from './ids.ts'
import type { Mercenary } from './types.ts'

/**
 * A mercenary's turn in a fight (stage 6 Task 6): the skill it was casting lands, or it uses one of its skills, or it
 * makes a normal attack (fight/step.ts). Its skills go through the stage 5 pipeline with the mercenary as the caster
 * and a stand-in character (`mercenaryCaster`), the same turn as a homunculus's (`companionTurn`).
 *
 * Builder's call, OWNER APPROVED 2026-11-25 as built: the reference leaves the choice to the client's mercenary AI
 * script, so the order here is the builder's. The first skill of the first group that it wants and can use now is used; inside a group
 * the skills go in the order of its data row (mercenary_db.yml), each at the row's level:
 * 1. Cures (Regain, Tender, Benediction, Recuperate, Mental Cure, Compress): on its owner, else on itself, when that
 *    one has a status the skill ends.
 * 2. Scapegoat: only with `tuning.mercenaryUsesScapegoat`, when its owner's HP is below
 *    `tuning.mercenaryScapegoatBelowPercent` (the mercenary dies of it: loyalty −1).
 * 3. Skills for its owner (Devotion, Kyrie Eleison, Blessing, Increase AGI): when the owner lacks that status.
 * 4. Skills on itself (Weapon Quicken, Auto Berserk, Parrying, Reflect Shield, Berserk, Defender, Auto Guard,
 *    Magnificat): when it lacks that status; Sight only when a monster is hidden; Berserk only with
 *    `tuning.mercenaryUsesBerserk` (off by default: it empties the mercenary's SP, batch review B3).
 * 5. Skills on the enemy it would hit (Provoke, Decrease AGI, Lex Divina): when that one lacks the status.
 * 6. Everything else (damage skills and traps): whenever it can; a trap only when none of its own is on the field.
 * A skill needs more SP than it costs (skill.cpp:3605-3609, `companionCanUse`).
 */

type SkillAction = Extract<RuleAction, { kind: 'skill' }>

const CURES = new Set(Object.keys(MERCENARY_CURES).map(Number))
const FOR_OWNER = new Set<number>([M.ML_DEVOTION, M.MER_KYRIE, M.MER_BLESSING, M.MER_INCAGI])
const ON_SELF = new Set<number>([
  M.MER_QUICKEN,
  M.MER_AUTOBERSERK,
  M.MS_PARRYING,
  M.MS_REFLECTSHIELD,
  M.MS_BERSERK,
  M.ML_DEFENDER,
  M.ML_AUTOGUARD,
  M.MER_MAGNIFICAT,
  M.MER_SIGHT
])
const ON_ENEMY = new Set<number>([M.MER_PROVOKE, M.MER_DECAGI, M.MER_LEXDIVINA])
const TRAPS = new Set<number>([M.MA_SKIDTRAP, M.MA_LANDMINE, M.MA_SANDMAN, M.MA_FREEZINGTRAP])

/** Whether a trap laid by this fighter is still waiting on the field (a zone it owns whose skill is a trap). */
function hasActiveTrap(step: FightStep, actor: Combatant): boolean {
  return (step.enc.zones ?? []).some((zone) => zone.ownerId === actor.id && (step.data.skill(zone.skillId)?.flags.includes('IsTrap') ?? false))
}

/** The group a mercenary skill is in for the turn's order (1 to 6, see above). */
export function mercenarySkillGroup(skillId: number): number {
  if (CURES.has(skillId)) return 1
  if (skillId === M.MER_SCAPEGOAT) return 2
  if (FOR_OWNER.has(skillId)) return 3
  if (ON_SELF.has(skillId)) return 4
  if (ON_ENEMY.has(skillId)) return 5
  return 6
}

/** The owner as the pipeline sees a mercenary caster: the mercenary's skills, the owner's bag, no gear and no rules. */
export function mercenaryCaster(owner: Character, skills: Readonly<Record<number, number>>): Character {
  return { ...owner, skills: { ...skills }, skillRules: [], equipment: {}, ammo: null, copiedSkill: null }
}

/**
 * `mercenaryCaster`, made once per owner record (F4 speed fix: it was copied on every turn). A character is never
 * changed in place (a change puts a new record, engine/draft.ts), and nothing writes to the stand-in, so one owner
 * object always gives the same stand-in.
 */
const casters = new WeakMap<Character, { skills: Readonly<Record<number, number>>; caster: Character }>()
function casterFor(owner: Character, skills: Readonly<Record<number, number>>): Character {
  const known = casters.get(owner)
  if (known !== undefined && known.skills === skills) return known.caster
  const caster = mercenaryCaster(owner, skills)
  casters.set(owner, { skills, caster })
  return caster
}

/** The mercenary's skills that do something in a fight, in its turn's order (group, then the data row's order). */
export function mercenaryTurnSkills(data: GameData, m: Mercenary): readonly TurnSkill[] {
  const row = data.mercenary(m.mercId)
  return row === undefined ? [] : rowTurnSkills(row)
}

type TurnSkill = { readonly skillId: number; readonly level: number }

/** `mercenaryTurnSkills` of a data row, worked out once per row (F4 speed fix: it was rebuilt twice every turn). */
const turnSkills = new WeakMap<MercenaryRow, readonly TurnSkill[]>()
function rowTurnSkills(row: MercenaryRow): readonly TurnSkill[] {
  let skills = turnSkills.get(row)
  if (skills === undefined) {
    skills = Object.freeze(
      row.skills
        .filter((entry) => skillHandler(entry.skillId) !== undefined)
        .map((entry, index) => ({ skillId: entry.skillId, level: entry.maxLevel, group: mercenarySkillGroup(entry.skillId), index }))
        .sort((a, b) => a.group - b.group || a.index - b.index)
        .map(({ skillId, level }) => Object.freeze({ skillId, level }))
    )
    turnSkills.set(row, skills)
  }
  return skills
}

const percentOf = (fighter: Combatant): number => Math.trunc((fighter.hp * 100) / Math.max(fighter.maxHp, 1))
const lacks = (fighter: Combatant, status: string | null): boolean => status !== null && !hasStatus(fighter, status)

/**
 * Whether the status can never land on this target: the same BossResist / MvpResist refusals `applyStatus` makes
 * (`bossRefuses`, statuses/engine.ts), so a mercenary does not recast Decrease AGI or Lex Divina on a boss every turn.
 */
function statusRefused(step: FightStep, target: Combatant, status: string | null): boolean {
  if (status === null) return false
  return bossRefuses(step.data, target, step.data.status(status)?.flags ?? [])
}

/** The action for this skill now, or null when the mercenary does not want it. */
function wanted(step: FightStep, actor: Combatant, owner: Combatant | undefined, skillId: number, level: number): CompanionChoice | null {
  const action: SkillAction = { kind: 'skill', skillId, level }
  const status = step.data.skill(skillId)?.status ?? null
  switch (mercenarySkillGroup(skillId)) {
    case 1: {
      const cures = MERCENARY_CURES[skillId] ?? []
      const needs = (fighter: Combatant) => fighter.hp > 0 && cures.some((name) => hasStatus(fighter, name))
      if (owner !== undefined && needs(owner)) return { action: { ...action, target: 'ally' }, allyId: owner.id }
      return needs(actor) ? { action: { ...action, target: 'self' }, allyId: null } : null
    }
    case 2:
      return tuning.mercenaryUsesScapegoat && owner !== undefined && owner.hp > 0 && percentOf(owner) < tuning.mercenaryScapegoatBelowPercent
        ? { action, allyId: null }
        : null
    case 3:
      return owner !== undefined && owner.hp > 0 && lacks(owner, status) ? { action: { ...action, target: 'ally' }, allyId: owner.id } : null
    case 4:
      if (skillId === M.MS_BERSERK && !tuning.mercenaryUsesBerserk) return null
      if (skillId === M.MER_SIGHT && !step.enc.monsters.some((monster) => monster.hp > 0 && isHidden(monster))) return null
      return lacks(actor, status) ? { action, allyId: null } : null
    case 5: {
      const target = pickTarget(step.enc, actor, step.data)
      return target !== null && !statusRefused(step, target, status) && lacks(target, status) ? { action, allyId: null } : null
    }
    default:
      // A trap only when none of its own traps is still on the field (owner decision 2026-11-25, batch review L-4).
      if (TRAPS.has(skillId) && hasActiveTrap(step, actor)) return null
      return { action, allyId: null }
  }
}

/** The skill the mercenary uses now, or null for a normal attack. */
export function chooseMercenarySkill(step: FightStep, actor: Combatant, caster: Character, m: Mercenary): CompanionChoice | null {
  return chooseFrom(step, actor, caster, mercenaryTurnSkills(step.data, m))
}

function chooseFrom(step: FightStep, actor: Combatant, caster: Character, skills: readonly TurnSkill[]): CompanionChoice | null {
  const owner = step.enc.players.find((player) => player.id === ownerKey(actor.id))
  for (const { skillId, level } of skills) {
    if (!hasSkillHandler(skillId)) continue
    const choice = wanted(step, actor, owner, skillId, level)
    if (choice !== null && companionCanUse(step, actor, caster, choice.action, choice.allyId)) return choice
  }
  return null
}

/**
 * The mercenary's turn (`FightWorld.mercenaryTurn`): `acted` when a skill was cast or landed; otherwise the fight
 * makes a normal attack, coming back early for a skill when `skills`.
 */
export function mercenaryTurn(step: FightStep, actor: Combatant): { acted: boolean; skills: boolean } {
  const owner = step.world?.character(ownerKey(actor.id))
  const m = owner === undefined ? null : mercenaryOf(owner)
  const row = m === null ? undefined : step.data.mercenary(m.mercId)
  if (owner === undefined || m === null || row === undefined) return { acted: false, skills: false }
  const caster = casterFor(owner, mercenarySkills(row))
  const skills = rowTurnSkills(row)
  return companionTurn(step, actor, caster, () => chooseFrom(step, actor, caster, skills), skills.length > 0)
}
