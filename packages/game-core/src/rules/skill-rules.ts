import type { Item } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { hasArrived } from '../fight/focus.ts'
import { allyPicked } from '../fight/row-pick.ts'
import type { FightWorld } from '../fight/world.ts'
import { isUsableItem, itemHealing } from '../items/consumables.ts'
import { revivePercent } from '../items/revive.ts'
import type { Rng } from '../rng.ts'
import '../skills/all.ts'
import { aimOf, skillProblem, skillReachCells } from '../skills/pipeline.ts'
import { skillHandler } from '../skills/registry.ts'
import { copiedLevel } from '../skills/plagiarism.ts'
import type { Character, Combatant, Encounter, RuleAction, RuleCondition, SkillRule } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import {statusBlocks} from '../statuses/engine.ts'
import { statusEntry } from '../statuses/registry.ts'
import { conditionProblem, copyCondition, hasAllyCondition, isGroup, needsAlly, stageFiveCondition } from './conditions.ts'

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
  /** What the fight may read outside itself, for a skill that asks what its target wears. */
  world?: FightWorld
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
  return chooseTurn(character, actor, encounter, data, means).action
}

/** What `chooseTurn` decided: the action, and for an action aimed at an ally the player fighter it goes at. */
export type RuleChoice = { action: RuleAction; allyId: string | null }

/**
 * `chooseAction` with the ally an action goes at (stage 4 Task 2). An ally condition (`allyHpBelow`,
 * `allyLacksStatus`, `allyDead`) finds the ally; a skill with no `target` in such a rule goes at that ally unless
 * it is an attack or ground skill, so the returned action then names `target: 'ally'`. An action aimed at an ally
 * without an ally condition goes at the living ally with the lowest HP share (a reviving item: the first dead one).
 * The character itself is one of its allies, except for a skill that cannot target its user (`NoTargetSelf`:
 * Devotion, Providence, Suffragium...), and an ally the skill's handler refuses (`usableOn`: a Crusader for
 * Providence, a level gap above 10 for Devotion) or the rule's `pick` leaves out (not the tank, another row) is
 * passed over (`allyFits`).
 */
export function chooseTurn(
  character: Character,
  actor: Combatant,
  encounter: Encounter | null,
  data: GameData,
  means: RuleMeans = ANY_MEANS
): RuleChoice {
  for (const rule of character.skillRules) {
    if (rule.enabled === false) continue
    const action = aimedAction(rule, data)
    const fits = allyFits(action, actor, data, encounter, means.world)
    const ally = allyFound(rule.when, encounter, fits, actor, data)
    if (ally === null || !holds(rule.when, actor, encounter, data)) continue
    const allyId = allyFor(action, ally, encounter, data, fits)
    if (possible(action, character, actor, encounter, data, means, allyId)) return { action, allyId }
  }
  return { action: ATTACK, allyId: null }
}


/** Which allies an action may go at: every one, but for a skill that cannot target its user or whose handler refuses. */
export type AllyFilter = (ally: Combatant) => boolean
const ANY_ALLY: AllyFilter = () => true

/**
 * The allies a rule's action (as `aimedAction` aims it) may go at. A skill aimed at an ally and flagged `NoTargetSelf` (skill_db; unit.cpp:2214-2215 refuses it on
 * oneself) never goes at its user, and an ally the handler's `usableOn` refuses is passed over, so the rule finds
 * the next ally instead of failing on the first.
 */
export function allyFits(action: RuleAction, caster: Combatant, data: GameData, encounter: Encounter | null = null, world?: FightWorld): AllyFilter {
  if (action.kind !== 'skill' || action.target !== 'ally') return ANY_ALLY
  const noSelf = data.skill(action.skillId)?.flags.includes('NoTargetSelf') ?? false
  const usableOn = skillHandler(action.skillId)?.usableOn
  // A self skill aimed at an ally still goes at its user (`aimOf`), so the pick means nothing there.
  const pick = data.skill(action.skillId)?.targetType === 'Self' ? undefined : action.pick
  if (!noSelf && usableOn === undefined && pick === undefined) return ANY_ALLY
  const enc = encounter ?? undefined
  return (ally) =>
    !(noSelf && ally.id === caster.id) &&
    allyPicked(pick, ally, encounter) &&
    (usableOn === undefined || handlerAllows(() => usableOn(caster, ally, enc, action.level, action.selectedSkillId, data, undefined, world)))
}

/** A throwing `usableOn` lets the ally through: `skillProblem` then meets the throw and disables the skill once. */
function handlerAllows(ask: () => boolean): boolean {
  try {
    return ask()
  } catch {
    return true
  }
}

/**
 * The ally an ally condition finds in the fight; null when it holds for nobody (the rule does not apply);
 * undefined for a condition that is not about allies. Between fights there are no allies to look at.
 *
 * A plain ally condition or an "All of these" group aims at an ally that meets every ally condition in it, in the
 * order of the first one (lowest HP share for `allyHpBelow`, else party order), so "ally under 50% HP and without
 * Blessing" never picks a low ally who has Blessing. "Any of these" takes its ally from the first ally branch that holds
 * (given the `actor`; without one every branch counts; a holding branch about anything else is passed over); when no ally branch finds anyone the group fails here only
 * when every branch is about allies, since it may still hold through another one.
 */
export function allyFound(
  when: RuleCondition,
  encounter: Encounter | null,
  fits: AllyFilter = ANY_ALLY,
  actor: Combatant | null = null,
  data: GameData | null = null
): Combatant | null | undefined {
  if (!hasAllyCondition(when)) return undefined
  if (when.kind === 'any') {
    let missed = false
    for (const inner of when.conditions) {
      const ally = branchHolds(inner, actor, encounter, data) ? allyFound(inner, encounter, fits, actor, data) : null
      if (ally === null) missed ||= hasAllyCondition(inner)
      else if (ally !== undefined) return ally
    }
    return missed && when.conditions.every(hasAllyCondition) ? null : undefined
  }
  const order = firstAllyCondition(when)
  const players = (encounter?.players ?? []).filter((ally) => fits(ally) && allyMeets(when, ally, actor, encounter, data))
  if (order?.kind !== 'allyHpBelow') return players[0] ?? null
  let lowest: Combatant | null = null
  // The lowest share of its own maximum: a × B < b × A compares a/A with b/B in whole numbers.
  for (const ally of players) if (lowest === null || ally.hp * lowest.maxHp < lowest.hp * ally.maxHp) lowest = ally
  return lowest
}

/** Whether a branch of "Any of these" holds; without an actor (no fighter to judge by) every branch counts. */
function branchHolds(when: RuleCondition, actor: Combatant | null, encounter: Encounter | null, data: GameData | null): boolean {
  return actor === null || holds(when, actor, encounter, data)
}

/** The first plain ally condition in the rule, depth first: it orders the allies the rule may aim at. */
function firstAllyCondition(when: RuleCondition): RuleCondition | undefined {
  if (!isGroup(when)) return hasAllyCondition(when) ? when : undefined
  for (const inner of when.conditions) {
    const found = firstAllyCondition(inner)
    if (found !== undefined) return found
  }
  return undefined
}

/** The fight and the data may write one status in two ways (Maximizepower, MaximizePower), so names are compared in any case. */
function lacksStatus(fighter: Combatant, status: string): boolean {
  return statusEntry(fighter.statuses, status) === undefined
}

/** Marionette Control gives the caster the status its data names and the ally this other one; a second cast takes both back. */
const ON_THE_ALLY: ReadonlyMap<string, string> = new Map([['marionette', 'Marionette2']])
function hasCounterpart(ally: Combatant, status: string): boolean {
  const other = ON_THE_ALLY.get(status.toLowerCase())
  return other !== undefined && !lacksStatus(ally, other)
}

/** Whether this ally meets the ally conditions of the rule; conditions about anything else do not limit the ally. */
function allyMeets(when: RuleCondition, ally: Combatant, actor: Combatant | null, encounter: Encounter | null, data: GameData | null): boolean {
  switch (when.kind) {
    case 'all':
      return when.conditions.every((inner) => allyMeets(inner, ally, actor, encounter, data))
    case 'any':
      return when.conditions.some((inner) => branchHolds(inner, actor, encounter, data) && allyMeets(inner, ally, actor, encounter, data))
    case 'allyHpBelow':
      return ally.hp > 0 && ally.hp * 100 < when.percent * ally.maxHp
    case 'allyLacksStatus':
      return ally.hp > 0 && lacksStatus(ally, when.status) && !hasCounterpart(ally, when.status)
    case 'allyDead':
      return ally.hp <= 0
    default:
      return true
  }
}

/** True when the rule's condition holds for this fighter in this fight (null: between fights). */
export function ruleHolds(when: RuleCondition, actor: Combatant, encounter: Encounter | null, data: GameData | null = null): boolean {
  return holds(when, actor, encounter, data)
}

/** The rule's action with the aim an ally condition gives a skill that names none (see `chooseTurn`). */
export function aimedAction(rule: SkillRule, data: GameData): RuleAction {
  const action = rule.then
  if (action.kind !== 'skill' || action.target !== undefined) return action
  const skill = data.skill(action.skillId)
  const type = skill?.targetType
  if (type === undefined || type === 'Attack' || type === 'Ground') return action
  // A support skill that cannot target its user (Devotion, Providence) goes at an ally under any condition.
  if (!needsAlly(rule.when) && !(type === 'Support' && skill?.flags.includes('NoTargetSelf'))) return action
  return { ...action, target: 'ally' }
}

/** Whom an item is used on: what the rule says, else a dead ally for a reviving item and oneself for the rest. */
function itemAimOf(action: Extract<RuleAction, { kind: 'item' }>, item: Item): 'self' | 'ally' {
  return action.target ?? (revivePercent(item) > 0 ? 'ally' : 'self')
}

/** The player fighter an action aimed at an ally goes at, or null when the action is not aimed at an ally. */
export function allyFor(action: RuleAction, found: Combatant | undefined, encounter: Encounter | null, data: GameData, fits: AllyFilter = ANY_ALLY): string | null {
  const players = (encounter?.players ?? []).filter(fits)
  if (action.kind === 'item') {
    const item = data.item(action.itemId)
    if (item === undefined || itemAimOf(action, item) !== 'ally') return null
    return (found ?? players.find((ally) => ally.hp <= 0))?.id ?? null
  }
  if (action.kind !== 'skill' || action.target !== 'ally') return null
  if (found !== undefined) return found.id
  // A skill for fallen allies (Resurrection) goes at the first dead one it may raise.
  if (skillHandler(action.skillId)?.fallenAllies === true) return players.find((ally) => ally.hp <= 0)?.id ?? null
  let lowest: Combatant | null = null
  for (const ally of players) {
    if (ally.hp > 0 && (lowest === null || ally.hp * lowest.maxHp < lowest.hp * ally.maxHp)) lowest = ally
  }
  return lowest?.id ?? null
}

function holds(when: RuleCondition, actor: Combatant, encounter: Encounter | null, data: GameData | null): boolean {
  if (when.kind === 'all') return when.conditions.every((inner) => holds(inner, actor, encounter, data))
  if (when.kind === 'any') return when.conditions.some((inner) => holds(inner, actor, encounter, data))
  const later = stageFiveCondition(when, actor, encounter, data)
  if (later !== undefined) return later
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
      return lacksStatus(actor, when.status)
    case 'allyHpBelow':
    case 'allyLacksStatus':
    case 'allyDead':
      // The ally itself is found by `allyFound`; the condition holds when it finds one.
      return allyFound(when, encounter) !== null
    default:
      return false
  }
}

function livingMonsters(encounter: Encounter | null): number {
  let count = 0
  for (const monster of encounter?.monsters ?? []) if (monster.hp > 0 && hasArrived(monster, encounter?.nowMs ?? 0)) count++
  return count
}

function possible(
  action: RuleAction,
  character: Character,
  actor: Combatant,
  encounter: Encounter | null,
  data: GameData,
  means: RuleMeans,
  allyId: string | null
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
      if (item === undefined) return false
      if (itemAimOf(action, item) === 'self') {
        if (!isUsableItem(item)) return false
        if (actor.hp >= actor.maxHp && actor.sp >= actor.maxSp) return false
        const healing = itemHealing(item, actor, character, HEAL_PREVIEW, data)
        return (actor.hp < actor.maxHp && healing.hp > 0) || (actor.sp < actor.maxSp && healing.sp > 0)
      }
      // Only a reviving item can be used on someone else, and only on a dead ally.
      const ally = allyId === null ? undefined : encounter.players.find((player) => player.id === allyId)
      return revivePercent(item) > 0 && ally !== undefined && ally.hp <= 0
    }
    case 'skill':
      return encounter !== null && skillProblem(character, actor, action, encounter, data, means.zeny, allyId, undefined, means.onSkillFailure, means.world) === null
  }
}

/**
 * How far away the character starts its fights, in cells: the longest reach among its normal attack and the
 * skills in its rule list that are aimed at the enemy and that it could use. Never above `ENGAGE_MAX_CELLS`.
 */
export function engageRangeCells(character: Character, actor: Combatant, data: GameData): number {
  let cells = actor.attackRangeCells
  for (const rule of character.skillRules) {
    if (rule.enabled === false) continue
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
  for (const rule of character.skillRules) if (rule.enabled !== false && rule.then.kind === 'skill') return true
  return false
}

/**
 * A copy of a rule that passed `skillRulesProblem`, with only the fields its condition and action kinds have, so
 * nothing else from a command reaches the state or the save.
 */
export function copySkillRule(rule: SkillRule): SkillRule {
  const then = rule.then
  const action: RuleAction =
    then.kind === 'skill'
      ? {
          kind: 'skill',
          skillId: then.skillId,
          level: then.level,
          ...(then.target === undefined ? {} : { target: then.target }),
          ...(then.selectedSkillId === undefined ? {} : { selectedSkillId: then.selectedSkillId }),
          ...(then.pick === undefined ? {} : { pick: then.pick })
        }
      : then.kind === 'item'
        ? { kind: 'item', itemId: then.itemId, ...(then.target === undefined ? {} : { target: then.target }) }
        : { kind: then.kind }
  return { id: rule.id, ...(rule.enabled === undefined ? {} : { enabled: rule.enabled }), when: copyCondition(rule.when), then: action }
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
    if (rule.enabled !== undefined && typeof rule.enabled !== 'boolean') return `${at}: enabled must be a boolean.`
    const problem = conditionProblem(rule.when)
    if (problem !== null) return `${at} ${problem}`

    const then = rule.then as Record<string, unknown> | undefined
    const whole = (value: unknown): boolean => typeof value === 'number' && Number.isInteger(value) && value > 0
    switch (typeof then === 'object' && then !== null ? then.kind : undefined) {
      case 'attack':
      case 'sit':
        break
      case 'item':
        if (!whole(then?.itemId)) return `${at} must name an item.`
        if (then?.target !== undefined && then.target !== 'self' && then.target !== 'ally') return `${at}: an item is used on self or an ally.`
        break
      case 'skill':
        if (!whole(then?.skillId) || !whole(then?.level)) return `${at} must name a skill and a level.`
        if(then?.selectedSkillId!==undefined&&!whole(then.selectedSkillId))return `${at} must select a whole skill id.`
        if (then?.target !== undefined && then.target !== 'self' && then.target !== 'enemy' && then.target !== 'ally') {
          return `${at}: the target is self, ally or enemy.`
        }
        if (then?.pick !== undefined) {
          if (then.pick !== 'tank' && then.pick !== 'frontRow' && then.pick !== 'backRow') return `${at}: the pick is tank, frontRow or backRow.`
          // The tank is an ally; a row is of allies or of monsters, so the aim must say which.
          if (then.pick === 'tank' ? then.target !== 'ally' : then.target !== 'ally' && then.target !== 'enemy') {
            return `${at}: a ${then.pick} pick needs ${then.pick === 'tank' ? 'an ally' : 'an ally or enemy'} target.`
          }
        }
        break
      default:
        return `${at} has no action this version knows.`
    }
  }
  return null
}
