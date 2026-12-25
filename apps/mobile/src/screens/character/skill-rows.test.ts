import { applyCommand, createNewGame, SKILL, type Character, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { skillRows } from './skill-rows.ts'
import { weaponText } from './skill-tiers.ts'

const data = getGameData()

function novice(): Character {
  const state: GameState = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
  return state.characters.c1!
}
const id = (aegis: string) => data.skillByName(aegis)!.id
const swordman = (over: Partial<Character>): Character => ({ ...novice(), job: 'Swordman', baseLevel: 30, jobLevel: 20, ...over })

describe('skillRows', () => {
  it('lists a Novice with Basic Skill learnable while there are points, and none when there are not', () => {
    const withPoints = skillRows({ ...novice(), skillPoints: 3 }, data)
    expect(withPoints.find((row) => row.skillId === SKILL.NV_BASIC)).toMatchObject({ level: 0, maxLevel: 9, canLearn: true, why: null })
    const without = skillRows({ ...novice(), skillPoints: 0 }, data).find((row) => row.skillId === SKILL.NV_BASIC)!
    expect(without).toMatchObject({ canLearn: false, why: null })
  })

  it('says what a skill still needs, in the skills\' own names', () => {
    const rows = skillRows(swordman({ skillPoints: 5, skills: { [SKILL.NV_BASIC]: 9 } }), data)
    const magnum = rows.find((row) => row.name === 'Magnum Break')!
    expect(magnum.canLearn).toBe(false)
    expect(magnum.why).toBe('Needs Bash 5')
    expect(magnum.dimmed).toBe(true)
    expect(rows.find((row) => row.name === 'Bash')).toMatchObject({ canLearn: true, dimmed: false })
  })

  it('keeps a learned skill bright and drops the + at its highest level', () => {
    const rows = skillRows(swordman({ skillPoints: 5, skills: { [SKILL.NV_BASIC]: 9, [SKILL.SM_BASH]: 10 } }), data)
    expect(rows.find((row) => row.name === 'Bash')).toMatchObject({ level: 10, maxLevel: 10, canLearn: false, why: null, dimmed: false })
  })

  it('marks a skill with no handler as not in this version, with no +', () => {
    const rows = skillRows(swordman({ skillPoints: 5, skills: { [SKILL.NV_BASIC]: 9 } }), data)
    const missing = rows.filter((row) => row.notInVersion)
    expect(missing.length).toBeGreaterThan(0)
    for (const row of missing) expect(row).toMatchObject({ canLearn: false, why: 'Not in this version', dimmed: true })
  })

  it('a requirement that is not in this version falls away, and the row says so', () => {
    const bard: Character = { ...novice(), job: 'Bard', baseLevel: 99, jobLevel: 50, skillPoints: 5, skills: { [SKILL.NV_BASIC]: 9, [id('BA_MUSICALLESSON')]: 10 } }
    const row = skillRows(bard, data).find((r) => r.skillId === id('BA_DISSONANCE'))!
    expect(row.needs).toContainEqual({ skillId: id('BD_ADAPTATION'), text: `${data.skill(id('BD_ADAPTATION'))!.name} 1: not in this version, not needed`, met: true, notNeeded: true })
    expect(row.needs).toContainEqual({ skillId: id('BA_MUSICALLESSON'), text: 'Music Lessons 1', met: true, notNeeded: false })
    expect(row.why ?? '').not.toContain(data.skill(id('BD_ADAPTATION'))!.name)
  })
})

describe('weaponText', () => {
  it('reads the data weapon types as words, a one- and two-handed pair as the family', () => {
    expect(weaponText(['1hSpear', '2hSpear'])).toBe('a spear')
    expect(weaponText(['2hSword'])).toBe('a two-handed sword')
    expect(weaponText(['Musical', 'Whip'])).toBe('an instrument or a whip')
    expect(weaponText(['Dagger', '1hSword', '2hSword'])).toBe('a sword or a dagger')
  })
})
