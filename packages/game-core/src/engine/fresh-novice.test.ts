import { describe, expect, it } from 'vitest'
import { advance } from './advance.ts'
import { applyCommand } from './commands.ts'
import { createNewGame } from './new-game.ts'
import type { GameEvent } from '../fight/events.ts'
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
    // Stage 4 Task 4: a fresh Novice dies often there, and after three wipes in a row its party waits in town
    // (owner's rule). The player sends it back each time, every 10 minutes at the most.
    const events: GameEvent[] = []
    let resumed = 0
    for (let minutes = 0; minutes < 60; minutes += 10) {
      const result = advance(state, data, 600_000)
      events.push(...result.events)
      state = result.state
      if (state.parties.p1!.activity.kind === 'held') {
        const resume = applyCommand(state, data, { kind: 'resumeParty', partyId: 'p1' })
        expect(resume.error).toBeNull()
        state = resume.state
        resumed++
      }
    }
    expect(events.some((event) => event.kind === 'sat')).toBe(true)
    expect(events.filter((event) => event.kind === 'partyHeld')).toHaveLength(resumed)
    expect(state.characters.c1!.baseLevel).toBeGreaterThan(1)
  })
})
