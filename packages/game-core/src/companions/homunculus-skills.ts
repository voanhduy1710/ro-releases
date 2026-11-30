import type { HomunculusSkill } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { characterOf, ruleRefusal, unknownCharacter } from '../engine/command-kit.ts'
import type { CommandResult } from '../engine/command-types.ts'
import { openDraft, putCharacter } from '../engine/draft.ts'
import type { GameState } from '../state/types.ts'
import type { CompanionCommand } from './command-types.ts'
import { homunculusOf } from './fields.ts'
import { homunculusRow } from './homunculus.ts'
import type { Homunculus } from './types.ts'
import { homunculusEntryUnlocked, withHomunculusUnlocks } from './homunculus-unlocks.ts'

/**
 * The homunculus skill tree (stage 6 Task 5): each kind's 4 skills from `homunculus.json` (db/pre-re/homunculus_db.yml
 * `SkillTree`), learned one level per skill point with `learnHomunculusSkill`.
 *
 * As the reference: a skill becomes available (`hom_calc_skilltree_sub`, homunculus.cpp:319-358) when its intimacy,
 * evolution, level and prerequisite needs are met, and stays available from then on (companions/homunculus-unlocks.ts);
 * it is raised one level per skill point up to the tree's maximum (`hom_skillup`, homunculus.cpp:448-475). Skill points come every 3rd level
 * (`levelUpHomunculus`, homunculus.cpp:515-516).
 */

/**
 * `RequiredIntimacy` is written in whole points (910 in homunculus_db.yml) and kept times 100, as intimacy itself
 * (`entry.intimacy = intimacy * 100`, homunculus.cpp:1926), so the 4th skill needs intimacy 91,000 (910.00), compared
 * with `<` (homunculus.cpp:337). Evolution itself needs 911.00 and leaves 10.00 (conf/battle/homunc.conf), so the 4th
 * skill comes after the homunculus has grown close to its owner again.
 */
export const LEARN_INTIMACY_SCALE = 100

/** Why a skill of the tree cannot be raised one level now. */
export type HomunculusSkillProblem =
  | 'notInTree'
  | 'maxLevel'
  | 'needsEvolution'
  | 'intimacyTooLow'
  | 'levelTooLow'
  | 'prerequisite'
  | 'noSkillPoints'

export type HomunculusSkillRow = {
  skillId: number
  /** Level known now (0: not learned). */
  level: number
  maxLevel: number
  /** Why it cannot be raised now; null when one skill point raises it. */
  problem: HomunculusSkillProblem | null
  entry: HomunculusSkill
}

const knownLevel = (h: Homunculus, skillId: number): number => h.skills[skillId] ?? 0

/** Why `entry` cannot be raised one level now (homunculus.cpp:330-354 for a skill not known yet, 448-461 always). */
function entryProblem(h: Homunculus, entry: HomunculusSkill): HomunculusSkillProblem | null {
  const level = knownLevel(h, entry.skillId)
  // ref: src/map/homunculus.cpp:459 (`lv < hom_skill_tree_get_max`)
  if (level >= entry.maxLevel) return 'maxLevel'
  if (!homunculusEntryUnlocked(h, entry)) {
    // ref: src/map/homunculus.cpp:340-342 (`RequireEvolution`: the homunculus is its kind's evolved class)
    if (entry.needsEvolution && !h.evolved) return 'needsEvolution'
    // ref: src/map/homunculus.cpp:337-339
    if (entry.minIntimacy > 0 && h.intimacy < entry.minIntimacy * LEARN_INTIMACY_SCALE) return 'intimacyTooLow'
    // ref: src/map/homunculus.cpp:343-354
    if (entry.minLevel > h.level) return 'levelTooLow'
    if (entry.requires.some((need) => knownLevel(h, need.skillId) < need.level)) return 'prerequisite'
  }
  // ref: src/map/homunculus.cpp:458 (`level >= hom_skill_get_min_level`)
  if (h.level < entry.minLevel) return 'levelTooLow'
  // ref: src/map/homunculus.cpp:455
  if (h.skillPoints < 1) return 'noSkillPoints'
  return null
}

/** The kind's tree, in the data's order, with the level known and what blocks each skill. Empty for an unknown kind. */
export function learnableHomunculusSkills(h: Homunculus, data: GameData): HomunculusSkillRow[] {
  const row = homunculusRow(data, h.kind)
  if (row === undefined) return []
  return row.skills.map((entry) => ({ skillId: entry.skillId, level: knownLevel(h, entry.skillId), maxLevel: entry.maxLevel, problem: entryProblem(h, entry), entry }))
}

const MESSAGES: Record<HomunculusSkillProblem, string> = {
  notInTree: 'is not in its skill tree',
  maxLevel: 'is at its highest level',
  needsEvolution: 'needs the homunculus to be evolved',
  intimacyTooLow: 'needs intimacy 910.00',
  levelTooLow: 'needs a higher homunculus level',
  prerequisite: 'needs an earlier skill first',
  noSkillPoints: 'needs a skill point'
}

type Of<K extends CompanionCommand['kind']> = Extract<CompanionCommand, { kind: K }>

export function learnHomunculusSkill(state: GameState, data: GameData, command: Of<'learnHomunculusSkill'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const h = homunculusOf(character)
  if (h === null) return ruleRefusal(state, { kind: 'noHomunculus', message: `${character.name} has no homunculus.` })
  // ref: src/map/homunculus.cpp:453-454 (a resting homunculus learns nothing); a dead one is down until it is back.
  if (!h.alive) return ruleRefusal(state, { kind: 'homunculusDead', message: `${h.name} is dead.` })
  const entry = homunculusRow(data, h.kind)?.skills.find((skill) => skill.skillId === command.skillId)
  const problem: HomunculusSkillProblem | null = entry === undefined ? 'notInTree' : entryProblem(h, entry)
  const name = data.skill(command.skillId)?.name ?? `Skill ${String(command.skillId)}`
  if (problem !== null || entry === undefined) {
    const kind = problem ?? 'notInTree'
    return ruleRefusal(state, { kind, message: `${name} ${MESSAGES[kind]}.` })
  }
  const draft = openDraft(state)
  putCharacter(draft, {
    ...character,
    homunculus: withHomunculusUnlocks({ ...h, skills: { ...h.skills, [entry.skillId]: knownLevel(h, entry.skillId) + 1 }, skillPoints: h.skillPoints - 1 }, data)
  })
  return { state: draft.state, error: null }
}
