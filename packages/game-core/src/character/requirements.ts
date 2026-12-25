import type { SkillTreeEntry } from '@ro-idle/game-data'
import '../skills/all.ts'
import { hasSkillHandler } from '../skills/registry.ts'
import type { Character } from '../state/types.ts'

/**
 * The skills a skill of the tree asks for first (`Requires` of skill_tree.yml, pc_calc_skilltree, pc.cpp:2690-2720), as
 * this version can ask for them. The one place that decides it: the rules and the app's text both read it.
 *
 * Repair after 0.3.0: a required skill that is not in this version (no handler, the app shows it as "Not in this
 * version" with no "+") counts as met. It can never be learned, so everything behind it was locked for good: every
 * song and dance, the bombs, Call Homunculus, 55 skills in all. What the missing skill itself asks for is not asked.
 */
export type RequiredSkill = {
  skillId: number
  level: number
  /** The skill is not in this version, so it is not asked for. */
  fallsAway: boolean
  met: boolean
}

export function requiredSkills(entry: Pick<SkillTreeEntry, 'requires'>, skills: Character['skills']): RequiredSkill[] {
  return entry.requires.map(({ skillId, level }) => {
    const fallsAway = !hasSkillHandler(skillId)
    return { skillId, level, fallsAway, met: fallsAway || (skills[skillId] ?? 0) >= level }
  })
}

/** The first required skill the character still lacks; undefined when none is. */
export function missingSkill(entry: Pick<SkillTreeEntry, 'requires'>, skills: Character['skills']): RequiredSkill | undefined {
  return requiredSkills(entry, skills).find((need) => !need.met)
}
