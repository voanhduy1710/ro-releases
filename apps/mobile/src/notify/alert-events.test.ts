import { createNewGame, type GameEvent, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { readableMapName } from '../data/map-name-table.ts'
import { alertNotes } from './alert-events.ts'

const placeName = (map: string): string => readableMapName(map) ?? map

function game(): GameState {
  const state = createNewGame(1)
  const party = (id: string, name: string, town: string) => ({
    id,
    name,
    members: [],
    targetMap: null,
    town,
    location: town,
    activity: { kind: 'idle' as const },
    encounter: null,
    wipeStreak: 0,
    useKafra: true
  })
  return { ...state, parties: { p1: party('p1', 'Party 1', 'prontera'), p2: party('p2', 'Party 2', 'payon') } }
}

describe('alertNotes (stage 7: the exe notifies at once)', () => {
  it('partyHeld and restockFailed give the phone’s titles and sentences; other events give nothing', () => {
    const events = [
      { kind: 'partyHeld', atMs: 5, partyId: 'p2', reason: 'wipes' },
      { kind: 'restockFailed', atMs: 6, partyId: 'p1', missing: [] },
      { kind: 'partyWiped', atMs: 7, partyId: 'p1' }
    ] as unknown as GameEvent[]
    expect(alertNotes(events, game(), placeName)).toEqual([
      { title: 'Party held', body: 'Party 2 is held in Payon after 3 wipes.' },
      { title: 'Restock failed', body: 'Party 1 is waiting in its town: a restock item could not be bought.' }
    ])
    expect(alertNotes([], game(), placeName)).toEqual([])
  })
})
