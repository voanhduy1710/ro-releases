import { ELEMENTS, RACES, SIZES } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { focusFighter } from '../fight/focus.ts'
import { ensemblePartner } from '../skills/performance.ts'
import { statusEntry } from '../statuses/registry.ts'
import type { Combatant, Encounter, RuleCondition } from '../state/types.ts'
import { tuning } from '../tuning.ts'

/**
 * Stage 5 Task 13: the rule conditions about the target, the fight and the caster's own skill state, and the two
 * groups ("All of these", "Any of these"). `skill-rules.ts` keeps the stage 3/4 conditions and asks this file for
 * the rest; the groups are evaluated there, so this file does not import it back.
 */

/** Group kinds: a list of conditions that must all hold (`all`) or at least one (`any`). */
export type GroupCondition = Extract<RuleCondition, { kind: 'all' | 'any' }>

export function isGroup(when: RuleCondition): when is GroupCondition {
  return when.kind === 'all' || when.kind === 'any'
}

const ALLY_KINDS: ReadonlySet<RuleCondition['kind']> = new Set(['allyHpBelow', 'allyLacksStatus', 'allyDead'])

/** True when the condition, or any condition inside a group, is about an ally. */
export function hasAllyCondition(when: RuleCondition): boolean {
  return isGroup(when) ? when.conditions.some(hasAllyCondition) : ALLY_KINDS.has(when.kind)
}

/**
 * True when the rule holds only through an ally: a plain ally condition, an "All of these" group with one inside,
 * or an "Any of these" group whose every branch is. A rule that may also hold through the caster's own state
 * ("own HP under 30% or an ally's under 50%") is not aimed at an ally unless it says so.
 */
export function needsAlly(when: RuleCondition): boolean {
  if (!isGroup(when)) return ALLY_KINDS.has(when.kind)
  return when.kind === 'all' ? when.conditions.some(needsAlly) : when.conditions.every(needsAlly)
}

/**
 * The stage 5 conditions that need neither allies nor groups; undefined for any other kind. The target is the
 * party's focus monster (`focusFighter`), the one an attack without a target goes at. Between fights (no
 * encounter) none of them holds.
 */
export function stageFiveCondition(when: RuleCondition, actor: Combatant, enc: Encounter | null, data: GameData | null): boolean | undefined {
  switch (when.kind) {
    case 'targetIsBoss':
    case 'targetRaceIs':
    case 'targetElementIs':
    case 'targetSizeIs':
    case 'targetHasStatus':
    case 'targetLacksStatus':
    case 'targetCasting': {
      const target = enc === null ? null : focusFighter(enc)
      if (target === null) return false
      switch (when.kind) {
        // MVPs: the class the reference's boss flag covers (mob_db Class: Boss).
        case 'targetIsBoss': return target.monsterClass === 'Boss'
        case 'targetRaceIs': return target.race === when.race
        case 'targetElementIs': return target.element === when.element
        case 'targetSizeIs': return target.size === when.size
        case 'targetHasStatus': return statusEntry(target.statuses, when.status) !== undefined
        case 'targetLacksStatus': return statusEntry(target.statuses, when.status) === undefined
        case 'targetCasting': return target.casting !== undefined
      }
      return false
    }
    case 'spheresAtLeast':
      return (actor.spheres ?? 0) >= when.count
    case 'inCombo':
      // The Combo status remembers the skill that opened the window (skills/second/monk.ts).
      return statusEntry(actor.statuses, 'Combo')?.[1].vals?.[0] === when.skillId
    case 'zoneAbsent':
      return enc !== null && !(enc.zones ?? []).some((zone) => zone.skillId === when.skillId && zone.ownerId === actor.id && zone.endsAtMs > enc.nowMs)
    case 'fightStart':
      return enc !== null && enc.nowMs - enc.startedAtMs < tuning.ruleFightStartMs
    case 'partnerAvailable':
      return enc !== null && data !== null && ensemblePartner({ enc, data }, actor, when.skillId) !== null
    default:
      return undefined
  }
}

const PLAIN = new Set(['always', 'allyDead', 'targetIsBoss', 'targetCasting', 'fightStart'])
const STATUS = new Set(['selfLacksStatus', 'allyLacksStatus', 'targetHasStatus', 'targetLacksStatus'])
const PERCENT = new Set(['selfHpBelow', 'selfSpBelow', 'selfSpAtLeast', 'allyHpBelow'])
const COUNT = new Set(['monstersAtLeast', 'spheresAtLeast'])
const SKILL = new Set(['inCombo', 'zoneAbsent', 'partnerAvailable'])
const CHOICES: Record<string, { field: string; values: readonly string[] }> = {
  targetRaceIs: { field: 'race', values: RACES },
  targetElementIs: { field: 'element', values: ELEMENTS },
  targetSizeIs: { field: 'size', values: SIZES }
}

/** Deepest group nesting and longest group a rule may hold; they also stop a cyclic object from a command. */
export const GROUP_DEPTH = 3
export const GROUP_SIZE = 8

const whole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value)

/** What is wrong with a condition from outside (a command, a save), as the end of a sentence about the rule; null when well formed. */
export function conditionProblem(value: unknown, depth = 0): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'has no condition this version knows.'
  const when = value as Record<string, unknown>
  const kind = when.kind
  if (kind === 'all' || kind === 'any') {
    if (depth >= GROUP_DEPTH) return `nests groups more than ${GROUP_DEPTH} deep.`
    if (!Array.isArray(when.conditions) || when.conditions.length < 1 || when.conditions.length > GROUP_SIZE) {
      return `has a group that is not 1 to ${GROUP_SIZE} conditions.`
    }
    for (const inner of when.conditions) {
      const problem = conditionProblem(inner, depth + 1)
      if (problem !== null) return problem
    }
    return null
  }
  if (typeof kind !== 'string') return 'has no condition this version knows.'
  if (PLAIN.has(kind)) return null
  // Bounds as lenient as stage 3's check, so no older save is refused on load.
  if (STATUS.has(kind)) return typeof when.status === 'string' ? null : 'must name a status.'
  if (PERCENT.has(kind)) return whole(when.percent) && when.percent >= 0 ? null : 'has a percent that is not a whole number.'
  if (COUNT.has(kind)) return whole(when.count) && when.count >= 0 ? null : 'has a count that is not a whole number.'
  if (SKILL.has(kind)) return whole(when.skillId) && when.skillId > 0 ? null : 'must name a skill.'
  const choice = Object.hasOwn(CHOICES, kind) ? CHOICES[kind] : undefined
  if (choice !== undefined) return choice.values.includes(when[choice.field] as string) ? null : `names a ${choice.field} this version does not know.`
  return 'has no condition this version knows.'
}

/** The one field a condition kind carries besides `kind` (groups carry `conditions`), as `conditionProblem` checks it. */
function conditionField(kind: string): string | null {
  if (STATUS.has(kind)) return 'status'
  if (PERCENT.has(kind)) return 'percent'
  if (COUNT.has(kind)) return 'count'
  if (SKILL.has(kind)) return 'skillId'
  return Object.hasOwn(CHOICES, kind) ? CHOICES[kind]!.field : null
}

/**
 * A copy of a condition that passed `conditionProblem`, with only the fields its kind has: whatever else a command
 * brought along (a stray field, a cyclic object) does not reach the state or the save.
 */
export function copyCondition(when: RuleCondition): RuleCondition {
  if (isGroup(when)) return { kind: when.kind, conditions: when.conditions.map(copyCondition) }
  const field = conditionField(when.kind)
  const copy: Record<string, unknown> = { kind: when.kind }
  if (field !== null) copy[field] = (when as unknown as Record<string, unknown>)[field]
  return copy as RuleCondition
}
