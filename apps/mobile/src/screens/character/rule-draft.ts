import {
  hasActiveSkill,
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

/** How the conditions of a rule combine: every one must hold, or one is enough. */
export type GroupMode = 'all' | 'any'

/**
 * Whom a skill goes at, as the editor offers it. `default` leaves it to the engine. `tank`, `frontRow` and `backRow`
 * are the rule's `pick` (game-core fight/row-pick.ts): the tank is an ally; a row is allies for a support skill and
 * monsters for an attack (`RuleDraft.rowAt`).
 */
export type Aim = 'default' | 'self' | 'enemy' | 'ally' | 'tank' | 'frontRow' | 'backRow'

/**
 * The rule being built or edited: its conditions as a flat list (none means "always"), how they combine, and every
 * field the action pickers can set, so a picker never loses a choice.
 */
export interface RuleDraft {
  mode: GroupMode
  /** Plain conditions, or a group kept as it was loaded (shown as one line, removable). */
  conditions: RuleCondition[]
  /** Left out when the rule is on (the save's own default). */
  enabled?: boolean
  action: RuleAction['kind']
  skillId: number | null
  level: number
  aim: Aim
  /** For a row aim: whether the row is of allies or of monsters (set with the aim, from the skill's own aims). */
  rowAt?: 'ally' | 'enemy'
  itemId: number | null
  /** The loaded item rule's target, kept while the same item stays chosen (the editor has no picker for it). */
  itemTarget?: { itemId: number; target: 'self' | 'ally' }
  /** The loaded skill rule's chosen skill (Auto Spell, Abracadabra), kept while the same skill stays chosen. */
  selectedSkill?: { skillId: number; selectedSkillId: number }
}

/** What a condition asks for besides its kind. */
export type ConditionField = 'none' | 'percent' | 'count' | 'selfStatus' | 'allyStatus' | 'targetStatus' | 'race' | 'element' | 'size' | 'skill'

export interface ConditionChoice {
  kind: Exclude<RuleCondition['kind'], 'all' | 'any' | 'always'>
  label: string
  field: ConditionField
}

/** Every condition the editor can add, in the order it lists them. */
export const CONDITION_CHOICES: readonly ConditionChoice[] = [
  { kind: 'selfHpBelow', label: 'Own HP under', field: 'percent' },
  { kind: 'selfSpBelow', label: 'Own SP under', field: 'percent' },
  { kind: 'selfSpAtLeast', label: 'Own SP at least', field: 'percent' },
  { kind: 'selfLacksStatus', label: 'Self lacks status', field: 'selfStatus' },
  { kind: 'monstersAtLeast', label: 'Monsters at least', field: 'count' },
  { kind: 'fightStart', label: 'Fight start', field: 'none' },
  { kind: 'allyHpBelow', label: "Ally's HP under", field: 'percent' },
  { kind: 'allyLacksStatus', label: 'Ally lacks status', field: 'allyStatus' },
  { kind: 'allyDead', label: 'Ally is dead', field: 'none' },
  { kind: 'targetIsBoss', label: 'Target is a boss', field: 'none' },
  { kind: 'targetCasting', label: 'Target is casting', field: 'none' },
  { kind: 'targetRaceIs', label: 'Target race', field: 'race' },
  { kind: 'targetElementIs', label: 'Target element', field: 'element' },
  { kind: 'targetSizeIs', label: 'Target size', field: 'size' },
  { kind: 'targetHasStatus', label: 'Target has status', field: 'targetStatus' },
  { kind: 'targetLacksStatus', label: 'Target lacks status', field: 'targetStatus' },
  { kind: 'spheresAtLeast', label: 'Spirit spheres at least', field: 'count' },
  { kind: 'inCombo', label: 'Right after a combo skill', field: 'skill' },
  { kind: 'zoneAbsent', label: 'Own ground effect not down', field: 'skill' },
  { kind: 'partnerAvailable', label: 'Ensemble partner ready', field: 'skill' }
]

export const RACE_CHOICES = ['Formless', 'Undead', 'Brute', 'Plant', 'Insect', 'Fish', 'Demon', 'DemiHuman', 'Angel', 'Dragon'] as const
export const ELEMENT_CHOICES = ['Neutral', 'Water', 'Earth', 'Fire', 'Wind', 'Poison', 'Holy', 'Dark', 'Ghost', 'Undead'] as const
export const SIZE_CHOICES = ['Small', 'Medium', 'Large'] as const
/** Ailments a monster can be under, offered for the target's status besides the statuses the character's skills give. */
const AILMENTS = ['Stun', 'Freeze', 'Stone', 'Sleep', 'Poison', 'Curse', 'Silence', 'Blind', 'Bleeding', 'Confusion']

const SPHERE_SKILL = 261 // MO_CALLSPIRITS
const ENSEMBLE_JOBS = new Set(['Bard', 'Dancer', 'Clown', 'Gypsy'])

export const ACTION_CHOICES: { kind: RuleAction['kind']; label: string }[] = [
  { kind: 'skill', label: 'Use skill' },
  { kind: 'item', label: 'Use item' },
  { kind: 'sit', label: 'Sit and rest' },
  { kind: 'attack', label: 'Attack' }
]

export function newDraft(): RuleDraft {
  return { mode: 'all', conditions: [], action: 'skill', skillId: null, level: 1, aim: 'default', itemId: null }
}

/** Loads a saved rule into the editor: a top-level group becomes the list and its mode, "always" an empty list. */
export function draftOf(rule: SkillRule): RuleDraft {
  const draft = newDraft()
  const { when, then } = rule
  if (when.kind === 'all' || when.kind === 'any') {
    draft.mode = when.kind
    draft.conditions = structuredClone(when.conditions)
  } else if (when.kind !== 'always') {
    draft.conditions = [structuredClone(when)]
  }
  if (rule.enabled !== undefined) draft.enabled = rule.enabled
  draft.action = then.kind
  if (then.kind === 'skill') {
    draft.skillId = then.skillId
    draft.level = then.level
    draft.aim = then.pick === undefined ? (then.target ?? 'default') : then.pick
    if (then.pick === 'frontRow' || then.pick === 'backRow') draft.rowAt = then.target === 'enemy' ? 'enemy' : 'ally'
    if (then.selectedSkillId !== undefined) draft.selectedSkill = { skillId: then.skillId, selectedSkillId: then.selectedSkillId }
  }
  if (then.kind === 'item') {
    draft.itemId = then.itemId
    if (then.target !== undefined) draft.itemTarget = { itemId: then.itemId, target: then.target }
  }
  return draft
}

/** The draft's conditions as one: none is "always", one is itself, more are a group of the draft's mode. */
export function draftCondition(draft: RuleDraft): RuleCondition {
  if (draft.conditions.length === 0) return { kind: 'always' }
  if (draft.conditions.length === 1) return draft.conditions[0]!
  return { kind: draft.mode, conditions: draft.conditions }
}

/** The draft as a rule with the given id, or what is missing, in words. */
export function buildRule(draft: RuleDraft, id: string): { rule: SkillRule } | { problem: string } {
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
      then = { kind: 'item', itemId: draft.itemId, ...(draft.itemTarget?.itemId === draft.itemId ? { target: draft.itemTarget.target } : {}) }
      break
    case 'skill':
      if (draft.skillId === null) return { problem: 'Choose which skill to use.' }
      then = {
        kind: 'skill',
        skillId: draft.skillId,
        level: Math.max(1, draft.level),
        ...aimFields(draft),
        ...(draft.selectedSkill?.skillId === draft.skillId ? { selectedSkillId: draft.selectedSkill.selectedSkillId } : {})
      }
      break
  }
  const when = draftCondition(draft)
  return { rule: draft.enabled === undefined ? { id, when, then } : { id, enabled: draft.enabled, when, then } }
}

/** The action's `target` and `pick` for the draft's aim. */
function aimFields(draft: RuleDraft): { target?: 'self' | 'enemy' | 'ally'; pick?: 'tank' | 'frontRow' | 'backRow' } {
  switch (draft.aim) {
    case 'default':
      return {}
    case 'tank':
      return { target: 'ally', pick: 'tank' }
    case 'frontRow':
    case 'backRow':
      return { target: draft.rowAt ?? 'ally', pick: draft.aim }
    default:
      return { target: draft.aim }
  }
}

/** A new condition of this kind with its usual value, ready to be adjusted. */
export function defaultCondition(kind: ConditionChoice['kind'], character: Character, data: GameData): RuleCondition {
  const choice = CONDITION_CHOICES.find((one) => one.kind === kind)!
  const first = <T,>(list: readonly T[], fallback: T): T => list[0] ?? fallback
  switch (choice.field) {
    case 'percent':
      return { kind, percent: kind === 'selfSpAtLeast' ? 50 : 30 } as RuleCondition
    case 'count':
      return { kind, count: kind === 'monstersAtLeast' ? 3 : 1 } as RuleCondition
    case 'selfStatus':
    case 'allyStatus':
      return { kind, status: first(statusChoices(character, data), 'Blessing') } as RuleCondition
    case 'targetStatus':
      return { kind, status: first(targetStatusChoices(character, data), 'Stun') } as RuleCondition
    case 'race':
      return { kind: 'targetRaceIs', race: 'Demon' }
    case 'element':
      return { kind: 'targetElementIs', element: 'Undead' }
    case 'size':
      return { kind: 'targetSizeIs', size: 'Large' }
    case 'skill':
      return { kind, skillId: first(conditionSkillChoices(kind as 'inCombo' | 'zoneAbsent' | 'partnerAvailable', character, data), { skillId: 1, name: '' }).skillId } as RuleCondition
    case 'none':
      return { kind } as RuleCondition
  }
}

/** The conditions worth offering this character: the sphere, combo, zone and ensemble ones only to whom they apply. */
export function conditionChoices(character: Character, data: GameData): ConditionChoice[] {
  return CONDITION_CHOICES.filter((choice) => {
    switch (choice.kind) {
      case 'spheresAtLeast':
        return (character.skills[SPHERE_SKILL] ?? 0) > 0
      case 'inCombo':
      case 'zoneAbsent':
      case 'partnerAvailable':
        return conditionSkillChoices(choice.kind, character, data).length > 0
      default:
        return true
    }
  })
}

/**
 * The learned skills a skill condition can name: combo openers for "right after a combo skill" (skills whose next
 * step needs the Combo status), ground skills that leave something on the ground (`unit`) for "own ground effect not down", ensembles for "partner ready".
 */
export function conditionSkillChoices(kind: 'inCombo' | 'zoneAbsent' | 'partnerAvailable', character: Character, data: GameData): { skillId: number; name: string }[] {
  const list: { skillId: number; name: string }[] = []
  for (const [id, level] of Object.entries(character.skills)) {
    const skill = data.skill(Number(id))
    if (skill === undefined || level <= 0 || !hasSkillHandler(skill.id)) continue
    const fits =
      kind === 'zoneAbsent'
        ? skill.targetType === 'Ground' && skill.unit !== null
        : kind === 'partnerAvailable'
          ? ENSEMBLE_JOBS.has(character.job) && skill.flags.includes('IsEnsemble')
          : COMBO_OPENERS.has(skill.id)
    if (fits) list.push({ skillId: skill.id, name: skill.name })
  }
  return list.sort((a, b) => a.name.localeCompare(b.name))
}

/** Monk and Champion skills that open a combo window for the next (Triple Attack, Chain Combo, Combo Finish, Tiger Knuckle Fist, Chain Crush Combo). */
const COMBO_OPENERS = new Set([263, 272, 273, 371, 372])

/** A learned skill a rule may use: learned, active, and doing something in a fight of this version. */
export interface SkillChoice {
  skillId: number
  name: string
  /** The level the character has learned. */
  learned: number
  /** Whom it can go at; the editor greys out the rest. */
  aims: Aim[]
}

/**
 * Whom a skill can be aimed at, from its target type: attacks at the enemy or a row of monsters, self skills at
 * oneself, support at anyone, the tank or a row of allies.
 */
export function skillAims(targetType: string): Aim[] {
  switch (targetType) {
    case 'Attack':
    case 'Ground':
      return ['enemy', 'frontRow', 'backRow']
    case 'Self':
      return ['self']
    case 'Support':
      return ['self', 'ally', 'enemy', 'tank', 'frontRow', 'backRow']
    default:
      return ['self']
  }
}

export function skillChoices(character: Character, data: GameData): SkillChoice[] {
  const choices: SkillChoice[] = []
  for (const [id, level] of Object.entries(character.skills)) {
    const skill = data.skill(Number(id))
    if (skill === undefined || level <= 0 || skill.targetType === 'Passive' || !hasActiveSkill(skill.id)) continue
    choices.push({ skillId: skill.id, name: skill.name, learned: level, aims: skillAims(skill.targetType) })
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

/** Statuses a rule can check on the target: the common ailments and whatever the character's skills give. */
export function targetStatusChoices(character: Character, data: GameData): string[] {
  const names = new Set(AILMENTS.filter((name) => data.status(name) !== undefined))
  for (const name of statusChoices(character, data)) names.add(name)
  return [...names]
}
