import type { Party, PartyActivity } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { bannerOf, restLeftMs } from './banner-text.ts'

const party = (activity: PartyActivity, over: Partial<Party> = {}): Party => ({
  id: 'p1', name: 'Party 1', members: ['c1'], targetMap: 'prt_fild08', town: 'prontera', location: 'prontera', activity, encounter: null, wipeStreak: 0, useKafra: true, ...over
})
const mapName = (map: string): string => (map === 'prt_fild08' ? 'Prontera Field 08' : map)
const banner = (activity: PartyActivity, clockMs = 0, over: Partial<Party> = {}, missingShare = 0) => bannerOf({ party: party(activity, over), clockMs, mapName, missingShare })

describe('bannerOf', () => {
  it('says travelling with the goal, the time left and the length of the route', () => {
    expect(banner({ kind: 'travelling', route: ['prt_fild08'], arriveAtMs: 118_000, to: 'map' })).toEqual({ title: 'Travelling to Prontera Field 08', detail: '1:58 left · 1 map' })
    expect(banner({ kind: 'travelling', route: ['a', 'b'], arriveAtMs: 240_000, to: 'town' }, 0, { town: 'izlude' })).toEqual({
      title: 'Travelling to town (izlude)',
      detail: '4:00 left · 2 maps'
    })
  })

  it('says fighting, and looking for monsters with the wait', () => {
    expect(banner({ kind: 'fighting', nextEncounterAtMs: null }).title).toBe('Fighting')
    expect(banner({ kind: 'fighting', nextEncounterAtMs: 3_200 }, 1_000)).toEqual({ title: 'Looking for monsters', detail: 'next fight in 3 s' })
  })

  it('says resting with the seconds left, restocking and why a party is held', () => {
    expect(banner({ kind: 'resting', sinceMs: 0, nextTickAtMs: 10_000 }, 4_000, {}, 0.5)).toEqual({ title: 'Resting', detail: '19 s left' })
    expect(banner({ kind: 'restocking', doneAtMs: 7_000 }, 1_000, { location: 'izlude' })).toEqual({ title: 'Restocking in town', detail: 'izlude · 6 s left' })
    expect(banner({ kind: 'held', reason: 'restockFailed' }).title).toBe('Held in town')
    expect(banner({ kind: 'idle' }, 0, { targetMap: null }).detail).toBe('no map chosen yet')
  })
})

describe('restLeftMs', () => {
  it('waits out the delay, then a tick for every 4% missing', () => {
    expect(restLeftMs(0, 0, 0.5)).toBe(10_000 + 13_000)
    expect(restLeftMs(0, 20_000, 0)).toBe(0)
  })
})
