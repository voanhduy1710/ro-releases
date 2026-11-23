import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, characterIn, debugGame, pieceOf, play } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import { SKILL } from '../skills/ids.ts'
import type { GameState } from '../state/types.ts'
import { jobChangeOptions } from './job-change.ts'

const data = loadTestData()
const FIRST_JOBS = ['Swordman', 'Mage', 'Archer', 'Acolyte', 'Merchant', 'Thief']

const novice = (jobLevel: number, basicSkill: number, extra: Partial<Build> = {}): GameState =>
  addCharacter(debugGame(), data, { job: 'Novice', baseLevel: 15, jobLevel, skills: { NV_BASIC: basicSkill }, ...extra }).state
const refusal = (state: GameState, job: string) => applyCommand(state, data, { kind: 'changeJob', characterId: 'c1', job }).error

describe('jobChangeOptions', () => {
  it('offers the six 1st jobs to a Novice at job level 10 with Basic Skill 9', () => {
    expect(jobChangeOptions(characterIn(novice(10, 9), 'c1'), data)).toEqual(FIRST_JOBS)
  })

  it('offers nothing at job level 9, with Basic Skill 8, or to a Swordman', () => {
    expect(jobChangeOptions(characterIn(novice(9, 9), 'c1'), data)).toEqual([])
    expect(jobChangeOptions(characterIn(novice(10, 8), 'c1'), data)).toEqual([])
    const swordman = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 60, jobLevel: 50, skills: { NV_BASIC: 9 } }).state
    expect(jobChangeOptions(characterIn(swordman, 'c1'), data)).toEqual([])
  })
})

describe('changeJob', () => {
  it('refuses a Novice that is not ready, a job that is not a 1st job, and any later change, with notYet', () => {
    expect(refusal(novice(9, 9), 'Swordman')).toMatchObject({ kind: 'rule', rule: 'notYet' })
    expect(refusal(novice(10, 8), 'Swordman')).toMatchObject({ kind: 'rule', rule: 'notYet' })
    expect(refusal(novice(10, 9), 'Knight')).toMatchObject({ kind: 'rule', rule: 'notYet' })
    expect(refusal(novice(10, 9), 'Gunslinger')).toMatchObject({ kind: 'rule', rule: 'notYet' })
    expect(refusal(novice(10, 9), 'Wizzard')).toMatchObject({ kind: 'rule', rule: 'notYet' })
    const swordman = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 60, jobLevel: 50 }).state
    expect(refusal(swordman, 'Knight')).toMatchObject({ kind: 'rule', rule: 'notYet' })
    expect(applyCommand(novice(10, 9), data, { kind: 'changeJob', characterId: 'c9', job: 'Swordman' }).error?.kind).toBe('unknownCharacter')
  })

  it('makes a Swordman at job level 1 with full HP and SP, who keeps its skills and can learn Bash', () => {
    const before = novice(10, 9)
    const hurt = { ...before, characters: { c1: { ...characterIn(before, 'c1'), hp: 1, jobExp: 77, skillPoints: 0 } } }
    const state = play(hurt, data, { kind: 'changeJob', characterId: 'c1', job: 'Swordman' })
    const swordman = characterIn(state, 'c1')
    expect(swordman).toMatchObject({ job: 'Swordman', jobLevel: 1, jobExp: 0, baseLevel: 15, skillPoints: 0 })
    expect(swordman.skills).toMatchObject({ [SKILL.NV_BASIC]: 9, [SKILL.NV_FIRSTAID]: 1 })
    const fighter = playerFighter(swordman, state, data)
    expect([swordman.hp, swordman.sp]).toEqual([fighter.maxHp, fighter.maxSp])
    expect(fighter.maxHp).toBeGreaterThan(playerFighter(characterIn(before, 'c1'), before, data).maxHp)

    // With its first skill point as a Swordman it learns Bash: the 9 points of Basic Skill open the tree.
    const levelled = { ...state, characters: { c1: { ...swordman, jobLevel: 2, skillPoints: 1 } } }
    expect(characterIn(play(levelled, data, { kind: 'learnSkill', characterId: 'c1', skillId: SKILL.SM_BASH }), 'c1').skills[SKILL.SM_BASH]).toBe(1)
  })

  it('refuses a character waiting for a paid job change with alreadyChanging, and offers it nothing', () => {
    const ready = novice(10, 9)
    const waiting = { ...ready, characters: { c1: { ...characterIn(ready, 'c1'), jobChange: { toJob: 'Mage', readyAtMs: 3_600_000 } } } }
    expect(jobChangeOptions(characterIn(waiting, 'c1'), data)).toEqual([])
    expect(refusal(waiting, 'Swordman')).toMatchObject({ kind: 'rule', rule: 'alreadyChanging' })
    expect(characterIn(applyCommand(waiting, data, { kind: 'changeJob', characterId: 'c1', job: 'Swordman' }).state, 'c1').jobChange).toEqual({
      toJob: 'Mage',
      readyAtMs: 3_600_000
    })
  })

  it('takes off what the new job may not wear and keeps the rest', () => {
    // A Novice may hold a Knife and a Rod; a Swordman may not hold a Rod. The starter kit is pieces i1 and i2.
    const withKnife = play(novice(10, 9), data, { kind: 'changeJob', characterId: 'c1', job: 'Swordman' })
    expect(characterIn(withKnife, 'c1').equipment).toEqual({ rightHand: 'i1', armor: 'i2' })
    const withRod = play(novice(10, 9, { gear: ['Rod'] }), data, { kind: 'changeJob', characterId: 'c1', job: 'Swordman' })
    expect(characterIn(withRod, 'c1').equipment).toEqual({ armor: 'i2' })
    expect(pieceOf(withRod, data, 'Rod')).toBeDefined()
  })
})
