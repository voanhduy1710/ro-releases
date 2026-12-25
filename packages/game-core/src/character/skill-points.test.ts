import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import type { Character } from '../state/types.ts'
import { createCharacter } from './create.ts'
import { isRuleError } from './rule-error.ts'
import { learnSkill } from './skill-points.ts'

const data = loadTestData()
const id = (name: string): number => data.skillByName(name)?.id ?? -1
const BASIC = id('NV_BASIC')
const BASH = id('SM_BASH')
const MAGNUM = id('SM_MAGNUM')
const SWORD = id('SM_SWORD')

const novice = createCharacter({ id: 'c1', name: 'Aya', gender: 'Male', hair: { style: 1, color: 1 } })
/** A Swordman who has spent Basic Skill's 9 points and has plenty of points left. */
const swordman: Character = { ...novice, job: 'Swordman', jobLevel: 40, skillPoints: 40, skills: { [BASIC]: 9 } }

function learn(c: Character, skill: number, times = 1): Character | ReturnType<typeof learnSkill> {
  let current: Character = c
  for (let i = 0; i < times; i++) {
    const next = learnSkill(current, skill, data)
    if (isRuleError(next)) return next
    current = next
  }
  return current
}

describe('learnSkill', () => {
  it('spends a point on Basic Skill for a Novice and leaves the input alone', () => {
    const c = { ...novice, skillPoints: 1 }
    const result = learnSkill(c, BASIC, data)
    expect(isRuleError(result)).toBe(false)
    if (isRuleError(result)) return
    expect(result.skills[BASIC]).toBe(1)
    expect(result.skillPoints).toBe(0)
    expect(c.skills).toEqual(novice.skills)
    expect(c.skills[BASIC]).toBeUndefined()
  })

  it('refuses without a skill point', () => {
    expect(learnSkill(novice, BASIC, data)).toMatchObject({ kind: 'no-skill-points' })
  })

  it('a Novice learns only Novice skills', () => {
    expect(learnSkill({ ...novice, skillPoints: 5 }, BASH, data)).toMatchObject({ kind: 'not-on-tree' })
  })

  it('cannot go past a skill\'s maximum level (Basic Skill 9)', () => {
    const c = { ...novice, jobLevel: 10, skillPoints: 20 }
    expect(learn(c, BASIC, 9)).toMatchObject({ skills: { [BASIC]: 9 } })
    expect(learn(c, BASIC, 10)).toMatchObject({ kind: 'skill-at-max' })
  })

  it('a Swordman cannot learn Bash level 11', () => {
    expect(learn(swordman, BASH, 10)).toMatchObject({ skills: { [BASH]: 10 } })
    expect(learn(swordman, BASH, 11)).toMatchObject({ kind: 'skill-at-max' })
  })

  it('a Swordman cannot learn Magnum Break before Bash level 5', () => {
    expect(learn(swordman, MAGNUM)).toMatchObject({ kind: 'requirement' })
    expect(learn({ ...swordman, skills: { ...swordman.skills, [BASH]: 4 } }, MAGNUM)).toMatchObject({ kind: 'requirement' })
    expect(learn({ ...swordman, skills: { ...swordman.skills, [BASH]: 5 } }, MAGNUM)).toMatchObject({ skills: { [MAGNUM]: 1 } })
  })

  it('a required skill that is not in this version counts as met; the others are still asked for', () => {
    // Pneuma asks for Warp Portal 4 (skill_tree.yml), which this version leaves out; Warp Portal's own needs do not count.
    const acolyteDone: Record<number, number> = { [BASIC]: 9, [id('AL_HEAL')]: 10, [id('AL_DP')]: 10, [id('AL_DEMONBANE')]: 10, [id('AL_BLESSING')]: 10, [id('AL_INCAGI')]: 9 }
    const priest: Character = { ...novice, job: 'Priest', baseLevel: 99, jobLevel: 50, skillPoints: 5, skills: acolyteDone }
    expect(learn(priest, id('AL_PNEUMA'))).toMatchObject({ skills: { [id('AL_PNEUMA')]: 1 } })
    // Aspersio asks for Aqua Benedicta (left out) and for Impositio Manus 3 (in the game).
    expect(learn(priest, id('PR_ASPERSIO'))).toMatchObject({ kind: 'requirement', message: expect.stringContaining(String(id('PR_IMPOSITIO'))) })
  })

  it('a first job must spend the Novice points on Basic Skill before any job skill', () => {
    const early = { ...swordman, skills: { [BASIC]: 8 } }
    expect(learn(early, BASH)).toMatchObject({ kind: 'not-on-tree' })
    expect(learn(early, BASIC)).toMatchObject({ skills: { [BASIC]: 9 } })
  })

  it('a second job must also have spent the first job\'s points (job level 50 means 49 points)', () => {
    const knightSkill =
      data.skillTree('Knight')?.skills.find((e) => e.fromJob === 'Knight' && e.requires.length === 0 && e.minJobLevel === 0)?.skillId ?? -1
    const knight = (swordmanPoints: number): Character => {
      const skills: Record<number, number> = { [BASIC]: 9, [SWORD]: 10, [BASH]: 10, [id('SM_PROVOKE')]: 10, [id('SM_ENDURE')]: 10 }
      skills[MAGNUM] = swordmanPoints - 40
      return { ...novice, job: 'Knight', jobLevel: 50, skillPoints: 5, skills }
    }
    expect(knightSkill).toBeGreaterThan(0)
    expect(learn(knight(48), knightSkill)).toMatchObject({ kind: 'not-on-tree' })
    // Review L10: the refusal says the Swordman points come first, and how many are left.
    expect(learn(knight(48), knightSkill)).toMatchObject({ message: expect.stringMatching(/once the Swordman skills are done: spend 1 more point on them first$/) })
    expect(learn(knight(45), knightSkill)).toMatchObject({ message: expect.stringContaining('spend 4 more points') })
    expect(learn(knight(49), knightSkill)).toMatchObject({ skills: { [knightSkill]: 1 } })
  })

  it('refuses unknown skills and unknown jobs', () => {
    expect(learnSkill({ ...novice, skillPoints: 1 }, 999999, data)).toMatchObject({ kind: 'unknown-skill' })
    expect(learnSkill({ ...novice, job: 'Nobody', skillPoints: 1 }, BASIC, data)).toMatchObject({ kind: 'unknown-job' })
  })
})
