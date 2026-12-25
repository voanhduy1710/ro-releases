import { ARROW_CRAFTING_SKILL_ID } from '../arrows.ts'
import { missingSkill } from '../character/requirements.ts'
import type { GameData } from '../data/game-data.ts'
import { hasSkillHandler } from '../skills/registry.ts'
import type { Character } from '../state/types.ts'
import { tuning } from '../tuning.ts'

/**
 * Quest skills given although no fight handler is registered for them: they are used outside fights. Arrow
 * Crafting (AC_MAKINGARROW, 147; npc/quests/skills/archer_skills.txt:54, npc/other/Global_Functions.txt:680) is
 * what unlocking an arrow asks for (`hasArrowCrafter`, arrows.ts); it stays unregistered as a combat skill.
 */
const GRANTED_WITHOUT_HANDLER: ReadonlySet<number> = new Set([ARROW_CRAFTING_SKILL_ID])

/**
 * The quest skills of the job's tree, learned free on reaching the job (plan default `questSkillsFree`; the
 * reference gives them by quest or by F_GetPlatinumSkills, npc/other/Global_Functions.txt:664-740, and again on
 * the High 1st job change, npc/pre-re/jobs/1-1/swordman.txt:62-65). Only skills this version can use (with a
 * handler, or listed in `GRANTED_WITHOUT_HANDLER`) are given, and only when the tree entry's prerequisites and
 * base and job levels are met right now. The tree is walked again after each round that granted something, so
 * a quest skill that needs another quest skill comes too, whatever the tree order. A quest skill whose entry asks
 * for a level the character does not yet have is not given later (no quest skill of the data asks for one today).
 */
export function withQuestSkills(character: Character, data: GameData): Character {
  if (!tuning.questSkillsFree) return character
  let skills: Character['skills'] | undefined
  for (let granted = true; granted; ) {
    granted = false
    for (const entry of data.skillTree(character.job)?.skills ?? []) {
      if (!(data.skill(entry.skillId)?.flags.includes('IsQuest') ?? false)) continue
      if (!hasSkillHandler(entry.skillId) && !GRANTED_WITHOUT_HANDLER.has(entry.skillId)) continue
      const known = skills ?? character.skills
      if ((known[entry.skillId] ?? 0) > 0) continue
      if (character.baseLevel < entry.minBaseLevel || character.jobLevel < entry.minJobLevel) continue
      if (missingSkill(entry, known) !== undefined) continue
      skills ??= { ...character.skills }
      skills[entry.skillId] = entry.maxLevel
      granted = true
    }
  }
  return skills === undefined ? character : { ...character, skills }
}
