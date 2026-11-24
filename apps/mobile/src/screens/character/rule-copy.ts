import type { Character, GameData, SkillRule } from '@ro-idle/game-core'
import { lacksSkill } from './rule-text.ts'

/** Same job line: the same first job (Priest, High Priest and Monk are all Acolytes; a Lord Knight is a Swordman). */
export function sameJobLine(source: Character, target: Character, data: GameData): boolean {
  const from = data.job(source.job)
  const to = data.job(target.job)
  return from !== undefined && to !== undefined && from.firstJob === to.firstJob
}

/**
 * The source's rules as the target gets them (owner's rule, stage 5): a rule whose skill the target has not
 * learned to the rule's level is copied switched off, so it is kept for later but never tried.
 */
export function copiedRules(source: Character, target: Character): SkillRule[] {
  return source.skillRules.map((rule) => {
    const copy = structuredClone(rule)
    if (lacksSkill(copy, target)) copy.enabled = false
    return copy
  })
}

/** One line of the copy pop-up. */
export interface CopyTarget {
  character: Character
  /** Same job line: it may be chosen. */
  offered: boolean
  /** Rules that arrive switched off because the target lacks the skill. */
  switchedOff: number
  /** The line under the name. */
  note: string
}

/** Every other character, those of the source's job line first, with what copying would do to each. */
export function copyTargets(source: Character, characters: readonly Character[], data: GameData): CopyTarget[] {
  const lines: CopyTarget[] = []
  for (const character of characters) {
    if (character.id === source.id) continue
    const offered = sameJobLine(source, character, data)
    const switchedOff = offered ? source.skillRules.filter((rule) => rule.enabled !== false && lacksSkill(rule, character)).length : 0
    const had = character.skillRules.length
    const note = !offered
      ? 'another job line: not offered'
      : switchedOff > 0
        ? `${switchedOff} ${switchedOff === 1 ? 'rule uses a skill' : 'rules use skills'} ${character.name} has not learned; copied switched off`
        : had === 0
          ? 'has no rules yet'
          : `replaces their ${had} ${had === 1 ? 'rule' : 'rules'}`
    lines.push({ character, offered, switchedOff, note })
  }
  return lines.sort((a, b) => Number(b.offered) - Number(a.offered))
}
