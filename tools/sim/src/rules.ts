import type { GameData, RuleAction, RuleCondition, SkillRule } from '@ro-idle/game-core'
import { SimError } from './options.ts'

export const RULES_HELP =
  'Rules are "when:then" pairs separated by ";", first match wins. When: always, hp<40, sp<15, sp>=50, mobs>=2, ' +
  'no=Blessing. Then: attack, sit, item=Red_Potion, skill=SM_BASH@10 (add >enemy or >self to aim it).'

function percent(text: string, what: string): number {
  const value = Number(text)
  if (!Number.isInteger(value) || value < 0) throw new SimError(`"${text}" in ${what} is not a whole number. ${RULES_HELP}`)
  return value
}

function condition(text: string): RuleCondition {
  if (text === 'always') return { kind: 'always' }
  if (text.startsWith('hp<')) return { kind: 'selfHpBelow', percent: percent(text.slice(3), text) }
  if (text.startsWith('sp<')) return { kind: 'selfSpBelow', percent: percent(text.slice(3), text) }
  if (text.startsWith('sp>=')) return { kind: 'selfSpAtLeast', percent: percent(text.slice(4), text) }
  if (text.startsWith('mobs>=')) return { kind: 'monstersAtLeast', count: percent(text.slice(6), text) }
  if (text.startsWith('no=')) return { kind: 'selfLacksStatus', status: text.slice(3) }
  throw new SimError(`There is no rule condition "${text}". ${RULES_HELP}`)
}

function action(text: string, data: GameData, skills: Record<string, number>): RuleAction {
  if (text === 'attack' || text === 'sit') return { kind: text }
  if (text.startsWith('item=')) {
    const item = data.itemByName(text.slice(5))
    if (item === undefined) throw new SimError(`There is no item "${text.slice(5)}" (use the internal name, for example Red_Potion).`)
    return { kind: 'item', itemId: item.id }
  }
  if (text.startsWith('skill=')) {
    const [use = '', aim] = text.slice(6).split('>')
    const [name = '', level] = use.split('@')
    const skill = data.skillByName(name)
    if (skill === undefined) throw new SimError(`There is no skill "${name}" (use the internal name, for example SM_BASH).`)
    if (aim !== undefined && aim !== 'enemy' && aim !== 'self') throw new SimError(`A skill is aimed at enemy or self, not "${aim}".`)
    const usedLevel = level === undefined ? (skills[name] ?? skill.maxLevel) : percent(level, text)
    return { kind: 'skill', skillId: skill.id, level: usedLevel, ...(aim === undefined ? {} : { target: aim }) }
  }
  throw new SimError(`There is no rule action "${text}". ${RULES_HELP}`)
}

/** Reads the `--rules` text into a rule list. A skill without `@level` is used at the level given in `--skills`. */
export function parseRules(text: string, data: GameData, skills: Record<string, number>): SkillRule[] {
  return text
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map((part, index) => {
      const at = part.indexOf(':')
      if (at < 0) throw new SimError(`The rule "${part}" has no ":". ${RULES_HELP}`)
      return { id: `r${index + 1}`, when: condition(part.slice(0, at).trim()), then: action(part.slice(at + 1).trim(), data, skills) }
    })
}
