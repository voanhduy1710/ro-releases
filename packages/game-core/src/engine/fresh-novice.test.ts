import { describe, expect, it } from 'vitest'
import { advance } from './advance.ts'
import { applyCommand } from './commands.ts'
import { createNewGame } from './new-game.ts'
import { loadTestData } from '../data/test-data.ts'

describe('a new Novice with untouched settings', () => {
  it('rests and gains levels over an hour on Prontera Field 08', () => {
    const data = loadTestData()
    let state = createNewGame(7)
    for (const command of [
      { kind: 'createCharacter', name: 'Fresh', gender: 'Male', hair: { style: 1, color: 0 } },
      { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' }
    ] as const) {
      const result = applyCommand(state, data, command)
      expect(result.error).toBeNull()
      state = result.state
    }
    const result = advance(state, data, 3_600_000)
    expect(result.events.some((event) => event.kind === 'sat')).toBe(true)
    expect(result.state.characters.c1!.baseLevel).toBeGreaterThan(1)
    // Unspent level-one stats can still lose fights; sitting must finish before searching resumes.
    let resting = false
    for (const event of result.events) {
      if (event.kind === 'sat') resting = true
      if (event.kind === 'stood') resting = false
      if (event.kind === 'encounterStart') {
        expect(resting).toBe(false)
        expect(event.monsters).toHaveLength(1)
      }
    }
  })

  it('survives an hour after allocating only its existing starting stat points', () => {
    const data = loadTestData()
    let state = applyCommand(createNewGame(7), data, {
      kind: 'createCharacter', name: 'Allocated', gender: 'Male', hair: { style: 1, color: 0 }
    }).state
    // Diagnostic control, not a new default build: spend the same 48 points available in the UI.
    for (const stat of ['str', 'agi', 'dex'] as const) {
      for (let n = 0; n < 8; n++) {
        const raised = applyCommand(state, data, { kind: 'raiseStat', characterId: 'c1', stat })
        expect(raised.error).toBeNull()
        state = raised.state
      }
    }
    expect(state.characters.c1!.statPoints).toBe(0)
    const sent = applyCommand(state, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    expect(sent.error).toBeNull()
    const result = advance(sent.state, data, 3_600_000)
    expect(result.events.filter((event) => event.kind === 'death' && event.id === 'c1')).toHaveLength(0)
    expect(result.events.filter((event) => event.kind === 'encounterEnd' && event.result === 'playersWon').length).toBeGreaterThan(100)
    expect(result.events.some((event) => event.kind === 'sat')).toBe(true)
    expect(result.state.characters.c1!.baseLevel).toBeGreaterThan(1)
    expect(result.state.characters.c1!.hp).toBeGreaterThan(0)
  })
})
