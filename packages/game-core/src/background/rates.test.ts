import { describe, expect, it } from 'vitest'
import type { Party } from '../state/types.ts'
import { emptyBackground, withoutRates, zeroRates } from './rates.ts'

const baseParty: Party = {
  id: 'p1', name: 'Party', members: ['c1'], targetMap: 'pay_dun00', town: 'payon', location: 'pay_dun00',
  activity: { kind: 'fighting', nextEncounterAtMs: null }, encounter: null, wipeStreak: 0, useKafra: true
}

describe('discarding a sampled bag with its rates', () => {
  it('closes item carry using the old bag scale before discarding it', () => {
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
    expect(after.background?.bagScale).toBeNull()
    expect(after.background?.rates).toBeNull()
    expect(after.background?.chunk).toBeNull()
    expect(party.background?.bagScale).toBe(2)
  })

  it('discards a remaining bag scale even when no rates or chunk remain', () => {
    const party: Party = { ...baseParty, background: { ...emptyBackground(1), bagScale: 2 } }
    expect(withoutRates(party).background?.bagScale).toBeNull()
    expect(party.background?.bagScale).toBe(2)
  })
})
