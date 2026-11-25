import { describe, expect, it } from 'vitest'
import type { GameState, Party } from '../state/types.ts'
import { emptyBackground, invalidateRatesAfterCommand, withoutRates, zeroRates } from './rates.ts'

const baseParty: Party = {
  id: 'p1', name: 'Party', members: ['c1'], targetMap: 'pay_dun00', town: 'payon', location: 'pay_dun00',
  activity: { kind: 'fighting', nextEncounterAtMs: null }, encounter: null, wipeStreak: 0, useKafra: true
}

describe('dropping the rates in the middle of a bag (review L7: the bag scale is kept)', () => {
  it('closes item carry at the bag scale and keeps the scale for the rest of the bag', () => {
    const party: Party = {
      ...baseParty,
      background: {
        ...emptyBackground(1),
        rates: { ...zeroRates(0, 1), usedPerHour: { c1: { 501: 1 } } },
        bagScale: 2,
        chunk: { startMs: 0, endMs: 3_600_000, paidToMs: 1_800_000, wipeAtMs: null }
      }
    }
    const after = withoutRates(party)
    expect(after.background?.carry.used.c1?.[501]).toBe(0.25)
    expect(after.background?.bagScale).toBe(2)
    expect(after.background?.rates).toBeNull()
    expect(after.background?.chunk).toBeNull()
    expect(party.background?.bagScale).toBe(2)
  })

  it('is the very same party when a bag scale is all it holds', () => {
    const party: Party = { ...baseParty, background: { ...emptyBackground(1), bagScale: 2 } }
    expect(withoutRates(party)).toBe(party)
  })

  it('keeps the scale when a command touches the party', () => {
    const party: Party = {
      ...baseParty,
      background: { ...emptyBackground(1), rates: zeroRates(0, 1), bagScale: 0.75, chunk: { startMs: 0, endMs: 60_000, paidToMs: 0, wipeAtMs: null } }
    }
    const before = { parties: { p1: party }, characters: {}, settings: { expRate: 1, dropRate: 1 } } as unknown as GameState
    const after = { ...before, parties: { p1: { ...party, useKafra: false } } } as GameState
    const cleared = invalidateRatesAfterCommand(before, after).parties.p1
    expect(cleared?.background?.rates).toBeNull()
    expect(cleared?.background?.bagScale).toBe(0.75)
  })
})
