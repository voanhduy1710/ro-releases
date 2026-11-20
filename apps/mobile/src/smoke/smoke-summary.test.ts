import { describe, expect, it } from 'vitest'
import { CURRENT_SAVE_VERSION, createRng } from '@ro-idle/game-core'
import { SMOKE_SEED, smokeSummary } from './smoke-summary.ts'

describe('smokeSummary', () => {
  it('reports the app version it was given and the save version of a new game', () => {
    const summary = smokeSummary('0.1.0')
    expect(summary.appVersion).toBe('0.1.0')
    expect(summary.saveVersion).toBe(CURRENT_SAVE_VERSION)
    expect(summary.seed).toBe(SMOKE_SEED)
  })

  it('gives the first number of the seeded random source, the same on every call', () => {
    const first = createRng(SMOKE_SEED).next()
    expect(smokeSummary('0.1.0').firstRandom).toBe(first)
    expect(smokeSummary('0.1.0').firstRandom).toBe(first)
    expect(first).toBeGreaterThanOrEqual(0)
    expect(first).toBeLessThan(1)
  })
})
