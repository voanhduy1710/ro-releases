import { describe, expect, it } from 'vitest'
import { elapsedSince, planFrame } from './elapsed.ts'

describe('elapsedSince', () => {
  it('is the time between two readings', () => {
    expect(elapsedSince(1000, 1016)).toBe(16)
  })

  it('is 0 when the clock moved backwards', () => {
    expect(elapsedSince(1000, 400)).toBe(0)
  })
})

describe('planFrame', () => {
  it('plays up to 250 ms as a frame', () => {
    expect(planFrame(16)).toEqual({ kind: 'frame', dtMs: 16 })
    expect(planFrame(250)).toEqual({ kind: 'frame', dtMs: 250 })
  })

  it('treats a longer gap as time away', () => {
    expect(planFrame(251)).toEqual({ kind: 'catchUp', gapMs: 251 })
  })
})
