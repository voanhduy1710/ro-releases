import { describe, expect, it } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { runSelfTest } from './run-self-test.ts'

describe('runSelfTest', () => {
  it('gives the pinned result from the data bundled into the app', () => {
    const report = runSelfTest(getGameData(), () => performance.now())
    expect({ length: report.length, checksum: report.checksum }).toEqual(report.expected)
    expect(report.same).toBe(true)
    expect(report.benchmark.fights).toBeGreaterThan(1_000)
  })
})
