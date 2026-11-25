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
  if (weapons !== null && weapons.length > 0) parts.push(`needs ${weaponText(weapons)}`)
  return parts.join(' · ')
}

/** Readable weapon names for the data's weapon types; a pair of one- and two-handed kinds reads as the family ("spear"). */
const WEAPON_NAMES: Readonly<Record<string, string>> = {
  Fist: 'bare fist', Dagger: 'dagger', '1hSword': 'one-handed sword', '2hSword': 'two-handed sword',
  '1hSpear': 'one-handed spear', '2hSpear': 'two-handed spear', '1hAxe': 'one-handed axe', '2hAxe': 'two-handed axe',
  Mace: 'mace', '2hMace': 'two-handed mace', Staff: 'staff', '2hStaff': 'two-handed staff', Bow: 'bow', Knuckle: 'knuckle',
  Musical: 'instrument', Whip: 'whip', Book: 'book', Katar: 'katar', Revolver: 'revolver', Rifle: 'rifle',
  Gatling: 'gatling gun', Shotgun: 'shotgun', Grenade: 'grenade launcher', Huuma: 'huuma shuriken'
}
const FAMILIES: readonly [string, string, string][] = [
  ['1hSword', '2hSword', 'sword'], ['1hSpear', '2hSpear', 'spear'], ['1hAxe', '2hAxe', 'axe'], ['Mace', '2hMace', 'mace'], ['Staff', '2hStaff', 'staff']
]

/** "a spear", "a dagger or a katar", "an instrument or a whip". */
export function weaponText(weapons: readonly string[]): string {
  const left = new Set(weapons)
  const names: string[] = []
  for (const [one, two, family] of FAMILIES) {
    if (left.has(one) && left.has(two)) {
      left.delete(one)
      left.delete(two)
      names.push(family)
    }
  }
  for (const weapon of left) names.push(Object.hasOwn(WEAPON_NAMES, weapon) ? WEAPON_NAMES[weapon]! : weapon.toLowerCase())
  return names.map((name) => `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`).join(' or ')
}

/** The character's rules that use the skill, as "Rule N: text". */
export function rulesUsing(character: Character, skillId: number, data: GameData): string[] {
  const lines: string[] = []
  character.skillRules.forEach((rule: SkillRule, index) => {
    if (rule.then.kind === 'skill' && rule.then.skillId === skillId) lines.push(`Rule ${index + 1}: ${ruleText(rule, data)}`)
  })
  return lines
}

/**
 * The client's description of a skill as the detail shows it: every line but the per-level ones ("[Lv 3]: ..."),
 * of which only the current and the next level are kept. The text is the client's own (fan-translated) words, not
 * this game's numbers.
 */
export function descriptionLines(lines: readonly string[], now: number, next: number): string[] {
  return lines.filter((line) => {
    const level = /^\[\s*(?:lv|level)\.?\s*(\d+)\s*\]/i.exec(line)
    if (level === null) return true
    const at = Number(level[1])
    return at === now || at === next
  })
}
