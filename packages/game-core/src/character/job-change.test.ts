import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, characterIn, debugGame, pieceOf, play } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import { SKILL } from '../skills/ids.ts'
import type { GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { jobChangeOptions } from './job-change.ts'

const data = loadTestData()
const FIRST_JOBS = ['Swordman', 'Mage', 'Archer', 'Acolyte', 'Merchant', 'Thief']

/** A Novice with every point spent, a Sword and 5 Red Potions (the Swordman quest's items) in the storage. */
const novice = (jobLevel: number, basicSkill: number, extra: Partial<Build> = {}): GameState => {
  const state = addCharacter(debugGame(), data, { job: 'Novice', baseLevel: 15, jobLevel, skills: { NV_BASIC: basicSkill }, ...extra }).state
  const c1 = characterIn(state, 'c1')
  return play({ ...state, characters: { c1: { ...c1, skillPoints: 0 } } }, data, { kind: 'debugGiveItem', itemId: 1101 }, { kind: 'debugGiveItem', itemId: 501, amount: 5 })
}
const becomeSwordman = (state: GameState): GameState =>
  advance(play(state, data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Swordman' }), data, tuning.jobChangeWaitMs.first).state

describe('jobChangeOptions', () => {
  it('offers a Novice the six 1st jobs and a Swordman its two 2nd jobs', () => {
    expect(jobChangeOptions(characterIn(novice(1, 0), 'c1'), data)).toEqual(FIRST_JOBS)
    const swordman = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 60, jobLevel: 50 }).state
    expect(jobChangeOptions(characterIn(swordman, 'c1'), data)).toEqual(['Knight', 'Crusader'])
  })
})

describe('the stand-in changeJob', () => {
  it('is refused with useStartJobChange, and an unknown character still says so', () => {
    expect(applyCommand(novice(10, 9), data, { kind: 'changeJob', characterId: 'c1', job: 'Swordman' }).error).toMatchObject({ kind: 'rule', rule: 'useStartJobChange' })
    expect(applyCommand(novice(10, 9), data, { kind: 'startJobChange', characterId: 'c9', toJob: 'Swordman' }).error?.kind).toBe('unknownCharacter')
  })
})

describe('a job change quest ends', () => {
  it('with a Swordman at job level 1 and full HP and SP, who keeps its skills and can learn Bash', () => {
    const before = novice(10, 9)
    const state = becomeSwordman(before)
    const swordman = characterIn(state, 'c1')
    expect(swordman).toMatchObject({ job: 'Swordman', jobLevel: 1, jobExp: 0, baseLevel: 15, skillPoints: 0 })
    expect(swordman.skills).toMatchObject({ [SKILL.NV_BASIC]: 9, [SKILL.NV_FIRSTAID]: 1 })
    const fighter = playerFighter(swordman, state, data)
    expect([swordman.hp, swordman.sp]).toEqual([fighter.maxHp, fighter.maxSp])
    const levelled = { ...state, characters: { c1: { ...swordman, jobLevel: 2, skillPoints: 1 } } }
    expect(characterIn(play(levelled, data, { kind: 'learnSkill', characterId: 'c1', skillId: SKILL.SM_BASH }), 'c1').skills[SKILL.SM_BASH]).toBe(1)
  })

  it('taking off what the new job may not wear and keeping the rest', () => {
    // A Novice may hold a Knife and a Rod; a Swordman may not hold a Rod. The starter kit is pieces i1 and i2.
    const withKnife = becomeSwordman(novice(10, 9))
    expect(characterIn(withKnife, 'c1').equipment).toEqual({ rightHand: 'i1', armor: 'i2' })
    const withRod = becomeSwordman(novice(10, 9, { gear: ['Rod'] }))
    expect(characterIn(withRod, 'c1').equipment).toEqual({ armor: 'i2' })
    expect(pieceOf(withRod, data, 'Rod')).toBeDefined()
  })
})
