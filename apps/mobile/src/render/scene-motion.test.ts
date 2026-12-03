import { describe, expect, it } from 'vitest'
import { approachAt, barFraction, coordinateAt, hpColor, travelOffset, knockbackAt } from './scene-motion.ts'

const timing = { startedAtMs: 1000, attackAtMs: 1160, returnAtMs: 1500, untilMs: 1680 }

describe('sprite-clock movement', () => {
  it('approaches, holds at the target for the swing, then returns exactly home', () => {
    expect(approachAt(timing, 1000)).toBe(0)
    expect(approachAt(timing, 1080)).toBe(0.5)
    expect(approachAt(timing, 1300)).toBe(1)
    expect(approachAt(timing, 1590)).toBe(0.5)
    expect(approachAt(timing, 1680)).toBe(0)
    expect(coordinateAt(40, 40, 140, timing, 1080)).toBe(90)
    expect(coordinateAt(40, 40, 140, timing, 1680)).toBe(40)
  })
  it('starts a retargeted approach at the interrupted coordinate without a jump', () => {
    const interrupted = coordinateAt(40, 40, 140, timing, 1080)
    const next = { ...timing, startedAtMs: 1080, attackAtMs: 1145 }
    expect(coordinateAt(40, interrupted, 240, next, 1080)).toBe(interrupted)
    expect(coordinateAt(40, interrupted, 240, next, 1145)).toBe(240)
  })
  it('keeps travel scroll bounded and continuous across tiled edges', () => {
    expect(travelOffset(1000, 360)).toBe(35)
    expect(travelOffset(20_000, 360)).toBeCloseTo(340)
    expect(travelOffset(1e9, 360)).toBeGreaterThanOrEqual(0)
    expect(travelOffset(1e9, 360)).toBeLessThan(360)
  })
})

describe('overhead bars', () => {
  it('limits heavy knockback to seven pixels and settles without accumulating drift', () => {
    expect(knockbackAt(1000, 1120, true)).toBe(7)
    expect(knockbackAt(1000, 1120, false)).toBe(0)
    expect(knockbackAt(1000, 1240, true)).toBe(0)
    expect(knockbackAt(1000, 999, true)).toBe(0)
  })
  it('clamps event resources and changes HP colour at half and quarter health', () => {
    expect(barFraction(-1, 100)).toBe(0)
    expect(barFraction(120, 100)).toBe(1)
    expect(barFraction(9, 0)).toBe(0)
    expect(hpColor(barFraction(51, 100))).toBe('#53cf62')
    expect(hpColor(barFraction(50, 100))).toBe('#eed34c')
    expect(hpColor(barFraction(25, 100))).toBe('#ed4949')
  })
})
