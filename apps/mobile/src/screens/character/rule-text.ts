import type { GameData, RuleAction, RuleCondition, SkillRule } from '@ro-idle/game-core'

/** A status name as a player reads it: `IncreaseAgi` is "Increase Agi", `Watk_Element` "Watk Element". */
export function statusText(status: string): string {
  return status.replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
}

export function conditionText(when: RuleCondition): string {
  switch (when.kind) {
    case 'always':
      return 'Always'
    case 'selfHpBelow':
      return `When own HP is under ${when.percent}%`
    case 'selfSpBelow':
      return `When own SP is under ${when.percent}%`
    case 'selfSpAtLeast':
      return `When own SP is at least ${when.percent}%`
    case 'monstersAtLeast':
      return `When ${when.count} or more monsters`
    case 'selfLacksStatus':
      return `When not under ${statusText(when.status)}`
    case 'allyHpBelow':
      return `When an ally's HP is under ${when.percent}%`
    case 'allyLacksStatus':
      return `When an ally is not under ${statusText(when.status)}`
    case 'allyDead':
      return 'When an ally is dead'
  }
}

export function actionText(then: RuleAction, data: GameData): string {
  switch (then.kind) {
    case 'attack':
      return 'attack normally'
    case 'sit':
      return 'sit and rest'
    case 'item':
      return `use ${data.item(then.itemId)?.name ?? `item ${then.itemId}`}`
    case 'skill': {
      const skill = data.skill(then.skillId)
      const level = skill !== undefined && then.level < skill.maxLevel ? ` Lv ${then.level}` : ''
      const aim = then.target === 'enemy' ? ' on the enemy' : then.target === 'self' ? ' on self' : then.target === 'ally' ? ' on an ally' : ''
      return `use ${skill?.name ?? `skill ${then.skillId}`}${level}${aim}`
    }
  }
}

/** One readable line for a rule: "When own HP is under 30%: use Red Potion". */
export function ruleText(rule: SkillRule, data: GameData): string {
  return `${conditionText(rule.when)}: ${actionText(rule.then, data)}`
}

/** The picture on a rule's row: the skill's or item's own icon; a sit or plain attack shows Basic Skill's. */
export type RuleIcon = { kind: 'skill'; aegisName: string; name: string } | { kind: 'item'; itemId: number; name: string }

export function ruleIcon(rule: SkillRule, data: GameData): RuleIcon {
  const then = rule.then
  if (then.kind === 'item') return { kind: 'item', itemId: then.itemId, name: data.item(then.itemId)?.name ?? 'Item' }
  if (then.kind === 'skill') {
    const skill = data.skill(then.skillId)
    return { kind: 'skill', aegisName: skill?.aegisName ?? '', name: skill?.name ?? 'Skill' }
  }
  return { kind: 'skill', aegisName: 'NV_BASIC', name: then.kind === 'sit' ? 'Sit' : 'Attack' }
}
