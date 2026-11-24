import type { Character, GameData, SkillRule } from '@ro-idle/game-core'
import type { Skill } from '@ro-idle/game-data'
import { ruleText } from './rule-text.ts'

/** The tier tabs of the character's tree (Novice, Swordman, Knight ...), lowest first. */
export function skillTiers(character: Character, data: GameData): { key: string; label: string }[] {
  const jobs = [...new Set(data.skillTree(character.job)?.skills.map(entry => entry.fromJob) ?? [])]
  const rank = (job: string) => {
    const record = data.job(job)
    const stage = record?.stage === 'novice' ? 0 : record?.stage === 'first' ? 1 : 2
    return (record?.tier === 'transcendent' ? 3 : 0) + stage
  }
  return jobs.sort((a, b) => rank(a) - rank(b)).map(key => ({ key, label: data.job(key)?.displayName ?? key }))
}

/** The tab to open first: the character's own job, else the highest tier. */
export function defaultTier(character: Character, tiers: { key: string }[]): string {
  return tiers.some(tab => tab.key === character.job) ? character.job : (tiers.at(-1)?.key ?? '')
}

const at = (values: number[], level: number): number => values[level - 1] ?? values.at(-1) ?? 0

/** "SP 22 · cast 1.0 s" for one level of a skill. */
export function levelCost(skill: Skill, level: number): string {
  const seconds = at(skill.castTime, level) / 1000
  return `SP ${at(skill.requires.spCost, level)} · cast ${seconds.toFixed(1)} s`
}

const TARGETS: Record<Skill['targetType'], string> = {
  Passive: '',
  Attack: 'one target',
  Ground: 'a cell',
  Self: 'self',
  Support: 'an ally',
  Trap: 'a cell'
}

/** "Lord Knight · active · one target, 4 cells · needs a spear": only the parts the data has. */
export function detailSubtitle(skill: Skill, fromJobName: string): string {
  const parts = [fromJobName, skill.targetType === 'Passive' ? 'passive' : 'active']
  const range = skill.range[0] ?? 0
  const cells = range > 0 ? `${range} cell${range === 1 ? '' : 's'}` : ''
  const aim = [TARGETS[skill.targetType], cells].filter(Boolean).join(', ')
  if (aim) parts.push(aim)
  const weapons = skill.requires.weapons
  if (weapons !== null && weapons.length > 0) parts.push(`needs a ${weapons.map(weapon => weapon.toLowerCase()).join(' or ')}`)
  return parts.join(' · ')
}

/** The character's rules that use the skill, as "Rule N: text". */
export function rulesUsing(character: Character, skillId: number, data: GameData): string[] {
  const lines: string[] = []
  character.skillRules.forEach((rule: SkillRule, index) => {
    if (rule.then.kind === 'skill' && rule.then.skillId === skillId) lines.push(`Rule ${index + 1}: ${ruleText(rule, data)}`)
  })
  return lines
}
