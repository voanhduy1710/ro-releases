import { describe, expect, it } from 'vitest'
import { ratesNote, rateText } from './rates-model.ts'

describe('rates text', () => {
  it('writes the rate as a multiplier', () => {
    expect(rateText(100)).toBe('×1')
    expect(rateText(250)).toBe('×2.5')
    expect(rateText(10)).toBe('×0.1')
  })

  it('says who sets the rates and how fresh they are', () => {
    const now = new Date(2026, 11, 1, 15, 0).getTime()
    const from = new Date(2026, 11, 1, 9, 5).toISOString()
    expect(ratesNote(undefined, null, null, now)).toBe("Set by the game owner for every player. The real game's rates are used.")
    expect(ratesNote(from, now, null, now)).toBe('Set by the game owner for every player. Changed today 09:05.')
    expect(ratesNote(from, null, 'no network', now)).toBe('Set by the game owner for every player. Could not check for new rates (no network): the last ones, from today 09:05, are used.')
    expect(ratesNote(undefined, null, 'no network', now)).toContain("Not read from the server yet (no network): the real game's rates are used.")
  })
})
