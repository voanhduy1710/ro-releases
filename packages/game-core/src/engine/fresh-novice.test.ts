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
    // Unspent level-one stats can still lose fights; sitting must finish before searching resumes (stage 3 review).
    let resting = false
    for (const event of events) {
      if (event.kind === 'sat') resting = true
      if (event.kind === 'stood') resting = false
      if (event.kind === 'encounterStart') expect(resting).toBe(false)
    }
  })

  it('stays alive most of an hour after allocating only its existing starting stat points', () => {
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
    // Owner 2026-12-11: new characters rest below 70% HP (was 90%; 50% for a few hours the same day, when this Novice
    // died twice in this hour). At 70% it does not die.
    expect(result.events.filter((event) => event.kind === 'death' && event.id === 'c1')).toHaveLength(0)
    expect(result.events.filter((event) => event.kind === 'encounterEnd' && event.result === 'playersWon').length).toBeGreaterThan(100)
    expect(result.events.some((event) => event.kind === 'sat')).toBe(true)
    expect(result.state.characters.c1!.baseLevel).toBeGreaterThan(1)
    expect(result.state.characters.c1!.hp).toBeGreaterThan(0)
  })
})
