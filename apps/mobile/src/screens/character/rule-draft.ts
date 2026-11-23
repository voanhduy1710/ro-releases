import {
  hasSkillHandler,
  hasStatusHandler,
  isUsableItem,
  type Character,
  type GameData,
  type GameState,
  type RuleAction,
  type RuleCondition,
  type SkillRule
} from '@ro-idle/game-core'

/** The rule being built or edited in the editor: every field the pickers can set, so a picker never loses a choice. */
export interface RuleDraft {
  condition: RuleCondition['kind']
  /** Percent or monster count, whichever the condition takes. */
  number: number
  status: string | null
  action: RuleAction['kind']
  skillId: number | null
  level: number
  /** `default` leaves the aim to the engine (attack skills at the enemy, the rest at oneself). */
  aim: 'default' | 'self' | 'enemy' | 'ally'
  itemId: number | null
}

export const CONDITION_CHOICES: { kind: RuleCondition['kind']; label: string; unit: '%' | 'monsters' | null }[] = [
  { kind: 'always', label: 'Always', unit: null },
  { kind: 'selfHpBelow', label: 'Own HP under', unit: '%' },
  { kind: 'selfSpBelow', label: 'Own SP under', unit: '%' },
  { kind: 'selfSpAtLeast', label: 'Own SP at least', unit: '%' },
  { kind: 'monstersAtLeast', label: 'Monsters at least', unit: 'monsters' },
  { kind: 'selfLacksStatus', label: 'Not under buff', unit: null }
]

export const ACTION_CHOICES: { kind: RuleAction['kind']; label: string }[] = [
  { kind: 'skill', label: 'Use skill' },
  { kind: 'item', label: 'Use item' },
  { kind: 'sit', label: 'Sit and rest' },
  { kind: 'attack', label: 'Attack' }
]

export function newDraft(): RuleDraft {
  return { condition: 'selfHpBelow', number: 30, status: null, action: 'item', skillId: null, level: 1, aim: 'default', itemId: null }
}

/** The number a condition starts with when it is picked. */
export function defaultNumber(kind: RuleCondition['kind']): number {
  return kind === 'monstersAtLeast' ? 1 : kind === 'selfSpAtLeast' ? 50 : 30
}

/** Loads a saved rule into the editor. */
export function draftOf(rule: SkillRule): RuleDraft {
  const draft = newDraft()
  const { when, then } = rule
  draft.condition = when.kind
  if ('percent' in when) draft.number = when.percent
  if (when.kind === 'monstersAtLeast') draft.number = when.count
  if (when.kind === 'selfLacksStatus' || when.kind === 'allyLacksStatus') draft.status = when.status
  draft.action = then.kind
  if (then.kind === 'skill') {
    draft.skillId = then.skillId
    draft.level = then.level
    draft.aim = then.target ?? 'default'
  }
  if (then.kind === 'item') draft.itemId = then.itemId
  return draft
}

/** The draft as a rule with the given id, or what is missing, in words. */
export function buildRule(draft: RuleDraft, id: string): { rule: SkillRule } | { problem: string } {
  const whole = Number.isInteger(draft.number) && draft.number > 0
  let when: RuleCondition
  switch (draft.condition) {
    case 'always':
      when = { kind: 'always' }
      break
    case 'selfLacksStatus':
      if (draft.status === null) return { problem: 'Choose which buff the character must lack.' }
      when = { kind: 'selfLacksStatus', status: draft.status }
      break
    case 'allyLacksStatus':
      if (draft.status === null) return { problem: 'Choose which buff the ally must lack.' }
      when = { kind: 'allyLacksStatus', status: draft.status }
      break
    case 'allyDead':
      when = { kind: 'allyDead' }
      break
    case 'monstersAtLeast':
      if (!whole) return { problem: 'Enter how many monsters, as a whole number.' }
      when = { kind: 'monstersAtLeast', count: draft.number }
      break
    default:
      if (!whole || draft.number > 100) return { problem: 'Enter a percentage from 1 to 100.' }
      when = { kind: draft.condition, percent: draft.number }
  }
  let then: RuleAction
  switch (draft.action) {
    case 'sit':
      then = { kind: 'sit' }
      break
    case 'attack':
      then = { kind: 'attack' }
      break
    case 'item':
      if (draft.itemId === null) return { problem: 'Choose which item to use.' }
      then = { kind: 'item', itemId: draft.itemId }
      break
    case 'skill':
      if (draft.skillId === null) return { problem: 'Choose which skill to use.' }
      then = { kind: 'skill', skillId: draft.skillId, level: Math.max(1, draft.level), ...(draft.aim === 'default' ? {} : { target: draft.aim }) }
      break
  }
  return { rule: { id, when, then } }
}

/** A learned skill a rule may use: learned, active, and doing something in this version. */
export interface SkillChoice {
  skillId: number
  name: string
  /** The level the character has learned. */
  learned: number
  /** Whether the skill may be aimed at oneself or an enemy (Heal can be both). */
  askAim: boolean
}

export function skillChoices(character: Character, data: GameData): SkillChoice[] {
  const choices: SkillChoice[] = []
  for (const [id, level] of Object.entries(character.skills)) {
    const skill = data.skill(Number(id))
    if (skill === undefined || level <= 0 || skill.targetType === 'Passive' || !hasSkillHandler(skill.id)) continue
    choices.push({ skillId: skill.id, name: skill.name, learned: level, askAim: skill.targetType === 'Support' })
  }
  return choices.sort((a, b) => a.name.localeCompare(b.name))
}

/** An item a rule or the restock list may use. */
export interface ItemChoice {
  itemId: number
  name: string
}

/** Items that heal and that the character carries, has on its restock list, or the storage holds. */
export function itemChoices(character: Character, state: GameState, data: GameData): ItemChoice[] {
  const ids = new Set<number>([
    ...Object.keys(character.carried).map(Number),
    ...character.restock.map((line) => line.itemId),
    ...Object.keys(state.account.storage.stacks).map(Number)
  ])
  const choices: ItemChoice[] = []
  for (const itemId of ids) {
    const item = data.item(itemId)
    if (item !== undefined && isUsableItem(item)) choices.push({ itemId, name: item.name })
  }
  return choices.sort((a, b) => a.name.localeCompare(b.name))
}

/** Buffs a rule can check for: the ones the character's learned skills give and this version knows. */
export function statusChoices(character: Character, data: GameData): string[] {
  const names = new Set<string>()
  for (const id of Object.keys(character.skills)) {
    const status = data.skill(Number(id))?.status
    if (status !== null && status !== undefined && hasStatusHandler(status)) names.add(status)
  }
  return [...names].sort()
}
