import { STATS } from '@ro-idle/game-data'
import { pointsSpent } from '../character/stat-points.ts'
import { countsAsSpent } from '../character/skill-points.ts'
import type { GameData } from '../data/game-data.ts'
import { canWear } from '../equipment/wear.ts'
import { skillRulesProblem } from '../rules/skill-rules.ts'
import { hasSkillHandler } from '../skills/registry.ts'
import type { Character, GameState, RuleCondition, SkillRule } from '../state/types.ts'
import type { Command, CommandResult } from './command-types.ts'
import { characterOf, invalid, isWhole, putChangedCharacter, refuse, ruleRefusal, unknownCharacter } from './command-kit.ts'
import { computeDerived } from '../derive/derived.ts'
import { changeStack, openDraft } from './draft.ts'
import { tuning } from '../tuning.ts'

/** Stage 3's commands about one character: its rule list, its points, its arrows and what it carries. */

type Of<K extends Command['kind']> = Extract<Command, { kind: K }>

function change(state: GameState, data: GameData, changed: Character): CommandResult {
  const draft = openDraft(state)
  putChangedCharacter(draft, data, changed)
  return { state: draft.state, error: null }
}

export function setSkillRules(state: GameState, data: GameData, command: Of<'setSkillRules'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const problem = skillRulesProblem(command.rules)
  if (problem !== null) return invalid(state, 'rules', problem)
  // Copied field by field: the list came from outside and may carry anything else.
  const rules: SkillRule[] = command.rules.map((rule) => ({ id: rule.id, ...(rule.enabled === undefined ? {} : { enabled: rule.enabled }), when: copyCondition(rule.when), then: { ...rule.then } }))
  return change(state, data, { ...character, skillRules: rules })
}

/** The fields a `RuleCondition` may have; a validated condition keeps only these, groups copied all the way down. */
const CONDITION_FIELDS = ['race', 'element', 'size', 'status', 'count', 'skillId', 'percent'] as const
function copyCondition(condition: RuleCondition): RuleCondition {
  const copy: Record<string, unknown> = { kind: condition.kind }
  if (condition.kind === 'all' || condition.kind === 'any') copy.conditions = condition.conditions.map(copyCondition)
  const fields = condition as unknown as Record<string, unknown>
  for (const field of CONDITION_FIELDS) if (fields[field] !== undefined) copy[field] = fields[field]
  return copy as RuleCondition
}

/** Every stat back to 1 and the points spent on them returned (free and unlimited, design 6.1). */
export function resetStats(state: GameState, data: GameData, command: Of<'resetStats'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const stats = { ...character.stats }
  for (const stat of STATS) stats[stat] = 1
  return change(state, data, { ...character, stats, statPoints: character.statPoints + pointsSpent(character.stats) })
}

/**
 * Every skill bought with skill points is forgotten and its points returned (free and unlimited, design 6.1).
 * Skills that cost no point - quest skills such as First Aid - stay.
 */
export function resetSkills(state: GameState, data: GameData, command: Of<'resetSkills'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const skills: Character['skills'] = {}
  let returned = 0
  for (const [id, level] of Object.entries(character.skills)) {
    if (countsAsSpent(data.skill(Number(id)))) returned += level
    else skills[Number(id)] = level
  }
  return change(state, data, { ...character, skills, skillPoints: character.skillPoints + returned })
}

/**
 * Chooses the ammunition a character shoots, or none. An arrow type has to be unlocked for the account
 * (`rule: notUnlocked`) and has to fit the weapon held, the job and the level (`rule: wrongAmmo`, `wrongJob` …,
 * the reasons of `canWear`).
 */
export function equipAmmo(state: GameState, data: GameData, command: Of<'equipAmmo'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const itemId = command.itemId
  if (itemId === null) return change(state, data, { ...character, ammo: null })

  const item = typeof itemId === 'number' ? data.item(itemId) : undefined
  if (item === undefined) return refuse(state, { kind: 'unknownItem', itemId: Number(itemId), message: `There is no item ${String(itemId)}.` })
  if (!state.account.unlockedArrows.includes(item.id)) {
    return ruleRefusal(state, { kind: 'notUnlocked', message: `${item.name} has not been unlocked yet.` })
  }
  const refusal = canWear(character, item, 'ammo', state, data)
  if (refusal !== null) return ruleRefusal(state, refusal)
  return change(state, data, { ...character, ammo: item.id })
}

/**
 * Sets how many of a plain item a character carries into the field; the difference comes out of the shared
 * storage or goes back into it. Refused when the storage does not hold enough (`notEnoughInStorage`) and when the
 * character could not carry the load (`rule: overweight`, as the reference refuses to pick up past the limit).
 */
export function carryItem(state: GameState, data: GameData, command: Of<'carryItem'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const item = isWhole(command.itemId, 0, Number.MAX_SAFE_INTEGER) ? data.item(command.itemId) : undefined
  if (item === undefined || item.type === 'Weapon' || item.type === 'Armor' || item.type === 'Ammo') {
    return refuse(state, { kind: 'unknownItem', itemId: Number(command.itemId), message: `Item ${String(command.itemId)} cannot be carried.` })
  }
  if (!isWhole(command.amount, 0, tuning.maxItemAmount)) return invalid(state, 'amount', `The amount must be 0 to ${tuning.maxItemAmount}.`)

  const more = command.amount - (character.carried[item.id] ?? 0)
  const stored = state.account.storage.stacks[item.id] ?? 0
  if (more > stored) {
    return refuse(state, { kind: 'notEnoughInStorage', itemId: item.id, have: stored, message: `The storage holds only ${stored} ${item.name}.` })
  }
  const carried = { ...character.carried }
  if (command.amount > 0) carried[item.id] = command.amount
  else delete carried[item.id]
  const loaded = { ...character, carried }

  const draft = openDraft(state)
  if (more !== 0) changeStack(draft, item.id, -more)
  const weights = more > 0 ? computeDerived(loaded, draft.state, data) : null
  if (weights !== null && weights.weightCarried > weights.weightLimit) {
    return ruleRefusal(state, { kind: 'overweight', message: `${character.name} cannot carry that many ${item.name}.` })
  }
  putChangedCharacter(draft, data, loaded)
  return { state: draft.state, error: null }
}

const debugOff = (state: GameState): CommandResult => refuse(state, { kind: 'debugOff', message: 'Debug commands are switched off.' })

/** Debug only: a skill at a level, without points or prerequisites; level 0 forgets it. */
export function debugSetSkill(state: GameState, data: GameData, command: Of<'debugSetSkill'>): CommandResult {
  if (!state.settings.debug) return debugOff(state)
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const skill = typeof command.skillId === 'number' ? data.skill(command.skillId) : undefined
  if (skill === undefined || !hasSkillHandler(skill.id)) {
    return invalid(state, 'skillId', `Skill ${String(command.skillId)} is not in this version.`)
  }
  if (!isWhole(command.level, 0, skill.maxLevel)) return invalid(state, 'level', `${skill.name} has levels 0 to ${skill.maxLevel}.`)
  const skills = { ...character.skills }
  if (command.level > 0) skills[skill.id] = command.level
  else delete skills[skill.id]
  return change(state, data, { ...character, skills })
}

/** Debug only: makes an arrow type unlimited for the account, as crafting it once will (stage 5). */
export function debugUnlockArrow(state: GameState, data: GameData, command: Of<'debugUnlockArrow'>): CommandResult {
  if (!state.settings.debug) return debugOff(state)
  const item = typeof command.itemId === 'number' ? data.item(command.itemId) : undefined
  if (item === undefined || item.type !== 'Ammo') {
    return refuse(state, { kind: 'unknownItem', itemId: Number(command.itemId), message: `Item ${String(command.itemId)} is not ammunition.` })
  }
  if (state.account.unlockedArrows.includes(item.id)) return { state, error: null }
  return { state: { ...state, account: { ...state.account, unlockedArrows: [...state.account.unlockedArrows, item.id] } }, error: null }
}
