import { describe, expect, it } from 'vitest'
import { CATCHUP_REAL_BUDGET_MS, runCatchUp } from './catch-up.ts'

/** A catch-up whose every engine call takes `costMs` on a clock that only the test moves. */
function fake(costMs: number) {
  let clock = 0
  const slices: number[] = []
  let pauses = 0
  const progress: number[] = []
  return {
    slices,
    progress,
    pauses: () => pauses,
    onProgress: (doneMs: number) => void progress.push(doneMs),
    deps: {
      skip: (gameMs: number) => {
        slices.push(gameMs)
        clock += costMs
      },
      nowMs: () => clock,
      pause: async () => void (pauses += 1)
    }
  }
}

describe('runCatchUp', () => {
  it('plays an hour as 60 slices of a minute', async () => {
    const run = fake(1)
    expect(await runCatchUp(3_600_000, run.onProgress, run.deps)).toEqual({ coveredMs: 3_600_000 })
    expect(run.slices).toHaveLength(60)
    expect(run.slices.every((slice) => slice === 60_000)).toBe(true)
    expect(run.progress.at(-1)).toBe(3_600_000)
  })

  it('pauses for the screen after every 50 ms of work', async () => {
    const run = fake(10)
    await runCatchUp(3_600_000, run.onProgress, run.deps)
    // 60 slices of 10 ms: a pause after every fifth.
    expect(run.pauses()).toBe(12)
    expect(run.progress.slice(0, 2)).toEqual([300_000, 600_000])
  })

  it('ends with a shorter slice when the gap is not whole minutes, and drops a fraction of a millisecond', async () => {
    const run = fake(1)
    expect(await runCatchUp(150_000.7, run.onProgress, run.deps)).toEqual({ coveredMs: 150_000 })
    expect(run.slices).toEqual([60_000, 60_000, 30_000])
  })

  it('stops when the work has used up the budget, and reports what it covered', async () => {
    const run = fake(1_000)
    const result = await runCatchUp(3_600_000, run.onProgress, run.deps)
    expect(run.slices).toHaveLength(CATCHUP_REAL_BUDGET_MS / 1_000)
    expect(result).toEqual({ coveredMs: 8 * 60_000 })
    expect(run.progress.at(-1)).toBe(8 * 60_000)
  })

  it('does nothing for no gap', async () => {
    const run = fake(1)
    expect(await runCatchUp(0, run.onProgress, run.deps)).toEqual({ coveredMs: 0 })
    expect(run.slices).toEqual([])
  })
})
