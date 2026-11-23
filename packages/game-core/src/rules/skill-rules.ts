import type { GameData } from '../data/game-data.ts'
import { isUsableItem, itemHealing } from '../items/consumables.ts'
import type { Rng } from '../rng.ts'
import '../skills/all.ts'
import { aimOf, skillProblem, skillReachCells } from '../skills/pipeline.ts'
import { skillHandler } from '../skills/registry.ts'
import { copiedLevel } from '../skills/plagiarism.ts'
import type { Character, Combatant, Encounter, RuleAction, RuleCondition, SkillRule } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import {statusBlocks} from '../statuses/engine.ts'

/**
 * The character's "when to do what" list (design 6.2). Stage 3 has the small form: own HP and SP, the number of
 * monsters, a missing buff; a skill, an item, sitting, or a plain attack. Stage 5 adds conditions and targets to
 * the same types.
 */

const ATTACK: RuleAction = { kind: 'attack' }
// Eligibility uses the healing range's upper endpoint; actual potion rolls still come only from the fight RNG.
const HEAL_PREVIEW: Rng = { next: () => 0, int: (_min, max) => max, chance: (rate) => rate > 0, state: () => 0 }

/** What the chooser may count on besides the character and the fight. */
export type RuleMeans = {
  onSkillFailure?:(skillId:number)=>void
  /** Zeny in the purse, for skills that cost it. */
  zeny: number
  /** False once the character has used its items for this turn. */
  items: boolean
}

const ANY_MEANS: RuleMeans = { zeny: Infinity, items: true }

/**
 * What the character does now: the action of the first rule whose condition holds and whose action is possible,
 * or a normal attack when there is none.
 *
 * `actor` is the character as a fighter (its HP, SP and statuses are the ones looked at); `encounter` is the fight
 * it is in, or null between fights. In a fight a skill is possible when it is learned, in this version, paid for
 * (SP, HP, zeny), off cooldown, usable with the weapon and arrows held, and its target is in reach; an item when
 * one is carried and it does something in this version. Sitting is only possible between fights, when there is
 * something to regenerate - and between fights nothing else is possible, so the answer there is `sit` or `attack`
 * (meaning: carry on).
 */
export function chooseAction(
  character: Character,
  actor: Combatant,
  encounter: Encounter | null,
  data: GameData,
  means: RuleMeans = ANY_MEANS
): RuleAction {
  for (const rule of character.skillRules) {
    if (holds(rule.when, actor, encounter) && possible(rule.then, character, actor, encounter, data, means)) return rule.then
  }
  return ATTACK
}

function holds(when: RuleCondition, actor: Combatant, encounter: Encounter | null): boolean {
  switch (when.kind) {
    case 'always':
      return true
    case 'selfHpBelow':
      return actor.hp * 100 < when.percent * actor.maxHp
    case 'selfSpBelow':
      return actor.sp * 100 < when.percent * actor.maxSp
    case 'selfSpAtLeast':
      return actor.sp * 100 >= when.percent * actor.maxSp
    case 'monstersAtLeast':
      return livingMonsters(encounter) >= when.count
    case 'selfLacksStatus':
      return actor.statuses[when.status] === undefined
  }
}

function livingMonsters(encounter: Encounter | null): number {
  let count = 0
  for (const monster of encounter?.monsters ?? []) if (monster.hp > 0) count++
  return count
}

function possible(
  action: RuleAction,
  character: Character,
  actor: Combatant,
  encounter: Encounter | null,
  data: GameData,
  means: RuleMeans
): boolean {
  switch (action.kind) {
    case 'attack':
      return true
    case 'sit':
      return encounter === null && (actor.hp < actor.maxHp || actor.sp < actor.maxSp)
    case 'item': {
      if(statusBlocks(actor,data,'NoConsumeItem')) return false
      if (encounter === null || !means.items || (character.carried[action.itemId] ?? 0) <= 0) return false
      const item = data.item(action.itemId)
      if (item === undefined || !isUsableItem(item)) return false
      if (actor.hp >= actor.maxHp && actor.sp >= actor.maxSp) return false
      const healing = itemHealing(item, actor, character, HEAL_PREVIEW, data)
      return (actor.hp < actor.maxHp && healing.hp > 0) || (actor.sp < actor.maxSp && healing.sp > 0)
    }
    case 'skill':
      return encounter !== null && skillProblem(character, actor, action, encounter, data, means.zeny,undefined,means.onSkillFailure) === null
  }
}

/**
 * How far away the character starts its fights, in cells: the longest reach among its normal attack and the
 * skills in its rule list that are aimed at the enemy and that it could use. Never above `ENGAGE_MAX_CELLS`.
 */
export function engageRangeCells(character: Character, actor: Combatant, data: GameData): number {
  let cells = actor.attackRangeCells
  for (const rule of character.skillRules) {
    const action = rule.then
    if (action.kind !== 'skill' || skillHandler(action.skillId) === undefined) continue
    const skill = data.skill(action.skillId)
    if (skill === undefined || aimOf(skill, action) !== 'enemy' || Math.max(character.skills[skill.id] ?? 0, copiedLevel(character, skill.id)) < action.level) continue
    cells = Math.max(cells, skillReachCells(skill, action.level, actor))
  }
  return Math.min(cells, tuning.engageMaxCells)
}

/** True when the list names a skill at all: such a character gets a turn as soon as a skill could follow an attack. */
export function usesSkills(character: Character): boolean {
  for (const rule of character.skillRules) if (rule.then.kind === 'skill') return true
  return false
}

const CONDITIONS: Record<RuleCondition['kind'], readonly string[]> = {
  always: [],
  selfHpBelow: ['percent'],
  selfSpBelow: ['percent'],
  selfSpAtLeast: ['percent'],
  monstersAtLeast: ['count'],
  selfLacksStatus: []
}

/**
 * Says what is wrong with a rule list that came from outside (a command, a save), or null when it is well formed:
 * a list of at most `maxSkillRules` rules with ids that are text and unique, a known condition with whole
 * numbers, and a known action. Whether a skill is learned or an item carried is not looked at: a rule that cannot
 * be followed is skipped when the time comes.
 */
export function skillRulesProblem(rules: unknown): string | null {
  if (!Array.isArray(rules)) return 'The rules must be a list.'
  if (rules.length > tuning.maxSkillRules) return `A character has at most ${tuning.maxSkillRules} rules.`
  const ids = new Set<string>()
  for (const [index, rule] of (rules as Partial<SkillRule>[]).entries()) {
    const at = `Rule ${index + 1}`
    if (typeof rule !== 'object' || rule === null) return `${at} is not a rule.`
    if (typeof rule.id !== 'string' || rule.id === '' || ids.has(rule.id)) return `${at} needs an id of its own.`
    ids.add(rule.id)

    const when = rule.when as Record<string, unknown> | undefined
    const numbers = typeof when === 'object' && when !== null ? CONDITIONS[when.kind as RuleCondition['kind']] : undefined
    if (when === undefined || numbers === undefined) return `${at} has no condition this version knows.`
    for (const field of numbers) {
      const value = when[field]
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return `${at}: ${field} must be a whole number.`
    }
    if (when.kind === 'selfLacksStatus' && typeof when.status !== 'string') return `${at} must name a status.`

    const then = rule.then as Record<string, unknown> | undefined
    const whole = (value: unknown): boolean => typeof value === 'number' && Number.isInteger(value) && value > 0
    switch (typeof then === 'object' && then !== null ? then.kind : undefined) {
      case 'attack':
      case 'sit':
        break
      case 'item':
        if (!whole(then?.itemId)) return `${at} must name an item.`
        break
      case 'skill':
        if (!whole(then?.skillId) || !whole(then?.level)) return `${at} must name a skill and a level.`
        if(then?.selectedSkillId!==undefined&&!whole(then.selectedSkillId))return `${at} must select a whole skill id.`
        if (then?.target !== undefined && then.target !== 'self' && then.target !== 'enemy') return `${at}: the target is self or enemy.`
        break
      default:
        return `${at} has no action this version knows.`
    }
  }
  return null
}
