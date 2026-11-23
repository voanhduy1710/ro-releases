import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { addCharacter, characterIn, debugGame } from '../engine/test-kit.ts'
import type { Character, GameState } from '../state/types.ts'
import { jobChangeOptions } from './job-change.ts'

const data = loadTestData()

const as = (job: string, extra: Partial<Character> = {}): GameState => {
  const state = addCharacter(debugGame(), data, { job, baseLevel: 15, jobLevel: 1 }).state
  return { ...state, characters: { c1: { ...characterIn(state, 'c1'), ...extra } } }
}
const options = (state: GameState): string[] => jobChangeOptions(characterIn(state, 'c1'), data)
const refusal = (state: GameState, job: string) => applyCommand(state, data, { kind: 'changeJob', characterId: 'c1', job }).error

describe('jobChangeOptions', () => {
  it('lists the six 1st jobs and the expanded ones that follow Novice', () => {
    const list = options(as('Novice'))
    for (const job of ['Swordman', 'Mage', 'Archer', 'Acolyte', 'Merchant', 'Thief']) expect(list).toContain(job)
    expect(list).not.toContain('Knight')
  })

  it('lists Knight and Crusader for a Swordman', () => {
    expect(options(as('Swordman')).sort()).toEqual(['Crusader', 'Knight'])
  })

  it('lists Hunter and Bard, not Dancer, for a male Archer', () => {
    const list = options(as('Archer', { gender: 'Male' }))
    expect(list).toContain('Hunter')
    expect(list).toContain('Bard')
    expect(list).not.toContain('Dancer')
  })

  it('lists only Lord Knight for a High Swordman reborn from Knight', () => {
    expect(options(as('Swordman_High', { rebornFrom: 'Knight' }))).toEqual(['Lord_Knight'])
  })

  it('lists nothing while a change is waiting', () => {
    expect(options(as('Swordman', { jobChange: { toJob: 'Knight', readyAtMs: 3_600_000 } }))).toEqual([])
  })
})

describe('changeJob', () => {
  it('is always refused with useStartJobChange and leaves the very same state', () => {
    for (const [state, job] of [
      [as('Novice', { skills: { 1: 9 } }), 'Swordman'],
      [as('Swordman'), 'Knight'],
      [as('Novice'), 'Wizzard']
    ] as const) {
      const result = applyCommand(state, data, { kind: 'changeJob', characterId: 'c1', job })
      expect(refusal(state, job)).toMatchObject({ kind: 'rule', rule: 'useStartJobChange' })
      expect(result.state).toBe(state)
    }
    expect(applyCommand(as('Novice'), data, { kind: 'changeJob', characterId: 'c9', job: 'Swordman' }).error?.kind).toBe('unknownCharacter')
  })
})
