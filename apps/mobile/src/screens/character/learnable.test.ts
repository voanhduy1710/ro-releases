import { applyCommand, createNewGame, hasSkillHandler, isRuleError, learnSkill, type Character } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { skillRows } from './skill-rows.ts'

/**
 * Repair after 0.3.0: 55 finished skills could never be learned, because the skill tree asked for a skill this version
 * leaves out first (no song, no dance, no bomb, no homunculus). Here every "+" the app shows is pressed, job after job, as a
 * player with enough points would.
 */
const data = getGameData()

const JOBS = [
  'Super_Novice', 'Knight', 'Crusader', 'Wizard', 'Sage', 'Hunter', 'Bard', 'Dancer', 'Priest', 'Monk', 'Blacksmith', 'Alchemist', 'Assassin', 'Rogue',
  'Lord_Knight', 'Paladin', 'High_Wizard', 'Professor', 'Sniper', 'Clown', 'Gypsy', 'High_Priest', 'Champion', 'Whitesmith', 'Creator', 'Assassin_Cross', 'Stalker'
]

function newCharacter(): Character {
  return applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state.characters.c1!
}

/** Novice, first job, second job, by the data's own order. */
function jobsUpTo(job: string): string[] {
  const chain: string[] = []
  for (let at = data.job(job); at !== undefined; at = at.previousJob === null ? undefined : data.job(at.previousJob)) chain.unshift(at.name)
  return chain
}

/** The quest skills come free with the job (`withQuestSkills`, jobs/quest-skills.ts; quest-skills.test.ts); no "+" gives them. */
function withQuestSkillsOf(character: Character): Character {
  const skills = { ...character.skills }
  for (const entry of data.skillTree(character.job)!.skills) {
    if (hasSkillHandler(entry.skillId) && data.skill(entry.skillId)!.flags.includes('IsQuest')) skills[entry.skillId] = entry.maxLevel
  }
  return { ...character, skills }
}

/** Every "+" the app shows, pressed until none is left. */
function pressEveryPlus(character: Character): Character {
  let current = character
  for (let pressed = true; pressed; ) {
    pressed = false
    for (const row of skillRows(current, data)) {
      if (!row.canLearn) continue
      const next = learnSkill(current, row.skillId, data)
      if (isRuleError(next)) throw new Error(`the + of ${row.name} was on, but: ${next.message}`)
      current = next
      pressed = true
    }
  }
  return current
}

describe('every finished skill can be learned', () => {
  it.each(JOBS)('%s: every skill of its tree that is in this version', (job) => {
    let character: Character = { ...newCharacter(), baseLevel: 99, skillPoints: 9_999 }
    for (const at of jobsUpTo(job)) {
      character = pressEveryPlus(withQuestSkillsOf({ ...character, job: at, jobLevel: data.job(at)!.maxJobLevel }))
    }
    const locked = skillRows(character, data).filter((row) => {
      const flags = data.skill(row.skillId)!.flags
      const bought = !flags.includes('IsQuest') && !flags.includes('IsWedding') && !flags.includes('IsSpirit')
      return hasSkillHandler(row.skillId) && bought && row.level < row.maxLevel
    })
    expect(locked.map((row) => `${row.name}: ${row.why}`)).toEqual([])
  })
})
