import { describe, expect, it } from 'vitest'
import { ARROW_CRAFTING_SKILL_ID, hasArrowCrafter } from '../arrows.ts'
import type { GameData } from '../data/game-data.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, characterIn, debugGame, skillId } from '../engine/test-kit.ts'
import { SKILL } from '../skills/ids.ts'
import type { Character, GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { withQuestSkills } from './quest-skills.ts'

const data = loadTestData()

/** A Novice ready for a 1st job whose change is already due (the wait itself is job-change.test.ts's business). */
function changing(toJob: string): GameState {
  const made = addCharacter(debugGame(), data, { job: 'Novice', baseLevel: 15, jobLevel: 10 })
  const novice = characterIn(made.state, made.id)
  const ready: Character = { ...novice, skillPoints: 0, skills: { ...novice.skills, [SKILL.NV_BASIC]: 9 }, partyId: null, jobChange: { toJob, readyAtMs: made.state.clockMs } }
  const parties = Object.fromEntries(Object.entries(made.state.parties).map(([id, party]) => [id, { ...party, members: party.members.filter((m) => m !== made.id) }]))
  return { ...made.state, parties, characters: { ...made.state.characters, [made.id]: ready } }
}

describe('quest skills come free with the job (plan default questSkillsFree)', () => {
  it('an Archer gets Arrow Crafting (archer_skills.txt:54) and so may unlock arrows, and the quest skills with a handler', () => {
    expect(tuning.questSkillsFree).toBe(true)
    expect(skillId(data, 'AC_MAKINGARROW')).toBe(ARROW_CRAFTING_SKILL_ID)
    const state = changing('Archer')
    expect(hasArrowCrafter(state)).toBe(false)
    const after = advance(state, data, 1).state
    const archer = characterIn(after, 'c1')
    expect(archer.job).toBe('Archer')
    expect(archer.skills[ARROW_CRAFTING_SKILL_ID]).toBe(1)
    expect(archer.skills[skillId(data, 'AC_CHARGEARROW')]).toBe(1)
    // Free: no skill point was paid for them.
    expect(archer.skillPoints).toBe(0)
    expect(hasArrowCrafter(after)).toBe(true)
  })

  it('grants quest skills whatever the tree order, and only at the entry levels', () => {
    const entry = (id: number, requires: { skillId: number; level: number }[], minJobLevel = 0) => ({ skillId: id, maxLevel: 1, fromJob: 'X', minBaseLevel: 0, minJobLevel, requires })
    const acolyte = { ...characterIn(changing('Acolyte'), 'c1'), job: 'Acolyte', jobLevel: 1, skills: {} }
    const fake: GameData = { ...data, skillTree: () => ({ job: 'Acolyte', skills: [entry(SKILL.AL_HOLYLIGHT, [{ skillId: ARROW_CRAFTING_SKILL_ID, level: 1 }]), entry(ARROW_CRAFTING_SKILL_ID, [])] }) }
    expect(withQuestSkills(acolyte, fake).skills).toEqual({ [ARROW_CRAFTING_SKILL_ID]: 1, [SKILL.AL_HOLYLIGHT]: 1 })
    const gated: GameData = { ...data, skillTree: () => ({ job: 'Acolyte', skills: [entry(ARROW_CRAFTING_SKILL_ID, [], 5)] }) }
    expect(withQuestSkills(acolyte, gated).skills).toEqual({})
    expect(withQuestSkills({ ...acolyte, jobLevel: 5 }, gated).skills).toEqual({ [ARROW_CRAFTING_SKILL_ID]: 1 })
    // A skill already known is kept as it is, and nothing changes: the very same character.
    const known = { ...acolyte, skills: { [ARROW_CRAFTING_SKILL_ID]: 1 } }
    expect(withQuestSkills(known, gated)).toBe(known)
  })

  it('gives nothing with the plan default off', () => {
    const switches = tuning as { questSkillsFree: boolean }
    switches.questSkillsFree = false
    try {
      expect(characterIn(advance(changing('Archer'), data, 1).state, 'c1').skills[ARROW_CRAFTING_SKILL_ID]).toBeUndefined()
    } finally {
      switches.questSkillsFree = true
    }
  })
})
