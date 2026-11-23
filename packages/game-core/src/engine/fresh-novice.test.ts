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
  })
})
