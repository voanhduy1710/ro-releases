import { applyCommand, createNewGame, type GameState, type Party, type PartyRates } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { earningsOf, earningsText } from './earnings-view.ts'

const data = getGameData()
const start: GameState = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
const party0 = Object.values(start.parties)[0]!

/** A two-member party measured at the given rates (only the fields the earnings read). */
function measured(expPerHour: PartyRates['expPerHour'], killsPerHour: PartyRates['killsPerHour']): Party {
  const rates = { expPerHour, killsPerHour } as PartyRates
  return { ...party0, members: ['c1', 'c2'], background: { ...party0.background!, rates } } as Party
}

const leader = { ...start.characters.c1!, baseLevel: 10, baseExp: 0 }
const state: GameState = { ...start, characters: { c1: leader, c2: { ...leader, id: 'c2' } } }
const needed = data.expTable(leader.job, 'base')!.exp[9]!

describe('earningsOf', () => {
  it('sums base and job exp and kills over the party', () => {
    const party = measured({ c1: { base: 1000, job: 400 }, c2: { base: 240.4, job: 210 } }, { 1002: 50, 1063: 35 })
    expect(earningsOf(party, state, data)).toMatchObject({ baseExpPerHour: 1240, jobExpPerHour: 610, killsPerHour: 85 })
  })

  it('is null while nothing is measured', () => {
    expect(earningsOf({ ...party0, background: { ...party0.background!, rates: null } } as Party, state, data)).toBeNull()
    const { background: _, ...bare } = party0
    expect(earningsOf(bare as Party, state, data)).toBeNull()
  })

  it('times the next level from the leader’s exp still needed over its own rate', () => {
    const halfway = { ...state, characters: { ...state.characters, c1: { ...leader, baseExp: needed - 500 } } }
    const party = measured({ c1: { base: 1000, job: 0 }, c2: { base: 9000, job: 0 } }, {})
    expect(earningsOf(party, halfway, data)?.levelInMs).toBe(30 * 60_000)
  })

  it('has no level time when the leader earns no base exp', () => {
    const party = measured({ c1: { base: 0, job: 5 }, c2: { base: 100, job: 5 } }, {})
    expect(earningsOf(party, state, data)?.levelInMs).toBeNull()
    expect(earningsOf(measured({ c2: { base: 100, job: 5 } }, {}), state, data)?.levelInMs).toBeNull()
  })
})

describe('earningsText', () => {
  it('writes one line, the level time last', () => {
    expect(earningsText({ baseExpPerHour: 1240, jobExpPerHour: 610, killsPerHour: 85, levelInMs: 31 * 60_000 })).toBe('Base 1,240/h · Job 610/h · 85 kills/h · level in 31 min')
    expect(earningsText({ baseExpPerHour: 12, jobExpPerHour: 6, killsPerHour: 1, levelInMs: 125 * 60_000 })).toBe('Base 12/h · Job 6/h · 1 kill/h · level in 2 h 5 min')
  })

  it('leaves the level time out when there is none, and says Measuring… for no earnings', () => {
    expect(earningsText({ baseExpPerHour: 1, jobExpPerHour: 2, killsPerHour: 3, levelInMs: null })).toBe('Base 1/h · Job 2/h · 3 kills/h')
    expect(earningsText(null)).toBe('Measuring…')
  })
})
