import { createNewGame, type GameEvent, type GameState } from '@ro-idle/game-core'
import { describe, expect, it, vi } from 'vitest'

const notify = vi.fn()
vi.mock('../platform/host.ts', () => ({ host: { kind: 'electron', bridge: { notify: (title: string, body: string) => notify(title, body) } } }))

vi.mock('../data/asset-index.ts', () => ({ assetIndex: { mapDisplayName: (map: string) => (map === 'payon' ? 'Payon' : map) } }))

const { notifyAlertEvents } = await import('./notify.web.ts')

describe('notifyAlertEvents (the exe, review M6)', () => {
  it('sends the note with the place as name + code', () => {
    const state = createNewGame(1)
    const party = { id: 'p2', name: 'Party 2', members: [], targetMap: null, town: 'payon', location: 'payon', activity: { kind: 'idle' as const }, encounter: null, wipeStreak: 0, useKafra: true }
    const game: GameState = { ...state, parties: { p2: party } }
    notifyAlertEvents([{ kind: 'partyHeld', atMs: 5, partyId: 'p2', reason: 'wipes' }] as unknown as GameEvent[], game)
    expect(notify).toHaveBeenCalledWith('Party held', 'Party 2 is held in Payon (payon) after 3 wipes.')
  })
})
