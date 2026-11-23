import { describe, expect, it } from 'vitest'
import { RATE_STEPS, rateText, stepRate } from './rates-model.ts'

describe('rate steps', () => {
  it('goes up and down the ladder', () => {
    expect(stepRate(100, 1)).toBe(150)
    expect(stepRate(100, -1)).toBe(50)
  })

  it('moves from a value that is not on the ladder to the next step in that direction', () => {
    expect(stepRate(120, 1)).toBe(150)
    expect(stepRate(120, -1)).toBe(100)
  })

  it('stops at the ends and never reaches 0 or goes above 100,000', () => {
    expect(stepRate(1, -1)).toBe(1)
    expect(stepRate(100_000, 1)).toBe(100_000)
    expect(Math.min(...RATE_STEPS)).toBeGreaterThan(0)
    expect(Math.max(...RATE_STEPS)).toBe(100_000)
  })

  it('writes the rate as a multiplier', () => {
    expect(rateText(100)).toBe('×1')
    expect(rateText(250)).toBe('×2.5')
    expect(rateText(10)).toBe('×0.1')
  })
})
