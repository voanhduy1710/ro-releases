import { aimedAction, copiedLevel, type Character, type GameData, type RuleAction, type RuleCondition, type SkillRule } from '@ro-idle/game-core'

/** A status name as a player reads it: `IncreaseAgi` is "Increase Agi", `Watk_Element` "Watk Element". */
export function statusText(status: string): string {
  return status.replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
}

const skillName = (skillId: number, data: GameData | undefined): string => data?.skill(skillId)?.name ?? `skill ${skillId}`

/** A condition as the end of "When …": "own HP is under 30%", "all of: fight starts · the target is a boss". */
export function conditionPhrase(when: RuleCondition, data?: GameData): string {
  switch (when.kind) {
    case 'all':
    case 'any': {
      const inner = when.conditions.map((one) => (one.kind === 'all' || one.kind === 'any' ? `(${conditionPhrase(one, data)})` : conditionPhrase(one, data)))
      return `${when.kind} of: ${inner.join(' · ')}`
    }
    case 'always':
      return 'always'
    case 'selfHpBelow':
      return `own HP is under ${when.percent}%`
    case 'selfSpBelow':
      return `own SP is under ${when.percent}%`
    case 'selfSpAtLeast':
      return `own SP is at least ${when.percent}%`
    case 'monstersAtLeast':
      return `${when.count} or more monsters`
    case 'selfLacksStatus':
      return `not under ${statusText(when.status)}`
    case 'allyHpBelow':
      return `an ally's HP is under ${when.percent}%`
    case 'allyLacksStatus':
      return `an ally lacks ${statusText(when.status)}`
    case 'allyDead':
      return 'an ally is dead'
    case 'fightStart':
      return 'the fight starts'
    case 'targetIsBoss':
      return 'the target is a boss'
    case 'targetCasting':
      return 'the target is casting'
    case 'targetRaceIs':
      return `the target's race is ${when.race}`
    case 'targetElementIs':
      return `the target's element is ${when.element}`
    case 'targetSizeIs':
      return `the target's size is ${when.size}`
    case 'targetHasStatus':
      return `the target has ${statusText(when.status)}`
    case 'targetLacksStatus':
      return `the target lacks ${statusText(when.status)}`
    case 'spheresAtLeast':
      return `${when.count} or more spirit spheres`
    case 'inCombo':
      return `right after ${skillName(when.skillId, data)}`
    case 'zoneAbsent':
      return `own ${skillName(when.skillId, data)} is not down`
    case 'partnerAvailable':
      return `a partner is ready for ${skillName(when.skillId, data)}`
  }
}

/** "Always", or "When …" with the condition's phrase. */
export function conditionText(when: RuleCondition, data?: GameData): string {
  return when.kind === 'always' ? 'Always' : `When ${conditionPhrase(when, data)}`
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
      const aim =
        then.pick === 'tank'
          ? ' on the tank'
          : then.pick !== undefined
            ? ` on the ${then.pick === 'frontRow' ? 'front' : 'back'} row${then.target === 'enemy' ? "'s monsters" : ''}`
            : then.target === 'enemy'
              ? ' on the enemy'
              : then.target === 'self'
                ? ' on self'
                : then.target === 'ally'
                  ? ' on an ally'
                  : ''
      return `use ${skill?.name ?? `skill ${then.skillId}`}${level}${aim}`
    }
  }
}

/** One readable line for a rule: "When own HP is under 30%: use Red Potion". */
export function ruleText(rule: SkillRule, data: GameData): string {
  return `${conditionText(rule.when, data)}: ${actionText(rule.then, data)}`
}

/** The second line of a rule row: what it does, as "Heal Lv 10", "Use Red Potion", "Sit and rest". */
export function actionTitle(then: RuleAction, data: GameData): string {
  switch (then.kind) {
    case 'attack':
      return 'Attack normally'
    case 'sit':
      return 'Sit and rest'
    case 'item':
      return `Use ${data.item(then.itemId)?.name ?? `item ${then.itemId}`}`
    case 'skill':
      return `${skillName(then.skillId, data)} Lv ${then.level}`
  }
}

/** The condition that finds the ally an "ally" aim goes at, searching inside groups. */
function allyKind(when: RuleCondition): 'allyDead' | 'allyLacksStatus' | 'allyHpBelow' | null {
  if (when.kind === 'all' || when.kind === 'any') {
    for (const inner of when.conditions) {
      const found = allyKind(inner)
      if (found !== null) return found
    }
    return null
  }
  return when.kind === 'allyDead' || when.kind === 'allyLacksStatus' || when.kind === 'allyHpBelow' ? when.kind : null
}

/** Whom an "ally" aim goes at, in words, given the rule's condition. */
export function allyAimText(when: RuleCondition, data: GameData, skillId: number | null): string {
  switch (allyKind(when)) {
    case 'allyDead':
      return 'dead ally'
    case 'allyLacksStatus':
      return 'ally without the status'
    case 'allyHpBelow':
      return 'lowest-HP ally'
    default:
      // Resurrection without a condition goes at the first fallen ally.
      return skillId !== null && data.skill(skillId)?.aegisName === 'ALL_RESURRECTION' ? 'dead ally' : 'lowest-HP ally'
  }
}

/** The chip after a rule's action: whom it goes at ("self", "focus", "lowest-HP ally"…); null for sit and attack. */
export function aimText(rule: SkillRule, data: GameData): string | null {
  const then = aimedAction(rule, data)
  if (then.kind === 'item') return then.target === 'ally' ? 'ally' : 'self'
  if (then.kind !== 'skill') return null
  const target = aimTarget(then, data)
  if (then.pick !== undefined && target !== 'self') return then.pick === 'tank' ? 'tank' : then.pick === 'frontRow' ? 'front row' : 'back row'
  if (target === 'enemy') return 'focus'
  if (target === 'self') return 'self'
  return allyAimText(rule.when, data, then.skillId)
}

function aimTarget(then: Extract<RuleAction, { kind: 'skill' }>, data: GameData): 'self' | 'enemy' | 'ally' {
  const type = data.skill(then.skillId)?.targetType
  return then.target ?? (type === 'Attack' || type === 'Ground' ? 'enemy' : 'self')
}

/**
 * True when the rule names a skill the character has neither learned nor copied with Plagiarism to the rule's level
 * (the larger of the two counts, as the rules themselves read it; review L4).
 */
export function lacksSkill(rule: SkillRule, character: Character): boolean {
  if (rule.then.kind !== 'skill') return false
  const skillId = rule.then.skillId
  return Math.max(character.skills[skillId] ?? 0, copiedLevel(character, skillId)) < rule.then.level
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
