import { describe, expect, it } from 'vitest'
import { gaugeFillWidth, gaugeLabel } from './gauge-math.ts'

describe('gaugeFillWidth', () => {
  it('is a quarter of the track at 50 of 200', () => {
    expect(gaugeFillWidth(50, 200, 400, 16)).toBe(100)
  })

  it('fills the whole track at full and above, and is empty at zero or below', () => {
    expect(gaugeFillWidth(200, 200, 400, 16)).toBe(400)
    expect(gaugeFillWidth(500, 200, 400, 16)).toBe(400)
    expect(gaugeFillWidth(0, 200, 400, 16)).toBe(0)
    expect(gaugeFillWidth(-5, 200, 400, 16)).toBe(0)
  })

  it('never shows less than the two end caps while something is left', () => {
    expect(gaugeFillWidth(1, 10_000, 400, 16)).toBe(16)
  })

  it('is empty for a max that is zero or not a number, and never wider than a short track', () => {
    expect(gaugeFillWidth(5, 0, 400, 16)).toBe(0)
    expect(gaugeFillWidth(5, Number.NaN, 400, 16)).toBe(0)
    expect(gaugeFillWidth(5, 10, 10, 16)).toBe(10)
  })
})

describe('gaugeLabel', () => {
  it('shows whole numbers and no negative current value', () => {
    expect(gaugeLabel(469.7, 538)).toBe('469 / 538')
    expect(gaugeLabel(-3, 10)).toBe('0 / 10')
  })
})
