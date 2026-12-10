import { describe, expect, it } from 'vitest'
import { runCatchUp } from './catch-up.ts'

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

  it('covers a 20-minute gap even when every slice takes a second of work', async () => {
    const run = fake(1_000)
    const result = await runCatchUp(20 * 60_000, run.onProgress, run.deps)
    expect(result).toEqual({ coveredMs: 20 * 60_000 })
    expect(run.slices).toHaveLength(20)
    expect(run.progress.at(-1)).toBe(20 * 60_000)
  })

  it('finishes 30 days, with progress that never goes back and pauses between bursts', async () => {
    const run = fake(10)
    const gap = 30 * 24 * 3_600_000
    expect(await runCatchUp(gap, run.onProgress, run.deps)).toEqual({ coveredMs: gap })
    expect(run.slices).toHaveLength(30 * 24 * 60)
    expect(run.pauses()).toBe(run.slices.length / 5)
    expect(run.progress.length).toBe(run.pauses() + 1)
    expect(new Set(run.progress).size).toBe(run.pauses())
    expect(run.progress.every((done, i) => i === 0 || done >= run.progress[i - 1]!)).toBe(true)
    expect(run.progress.at(-1)).toBe(gap)
  })

  it('plays the same slices in the same order as before for a gap that fitted the old budget', async () => {
    const run = fake(1)
    await runCatchUp(5 * 60_000 + 20_000, run.onProgress, run.deps)
    expect(run.slices).toEqual([60_000, 60_000, 60_000, 60_000, 60_000, 20_000])
  })

  it('does nothing for no gap', async () => {
    const run = fake(1)
    expect(await runCatchUp(0, run.onProgress, run.deps)).toEqual({ coveredMs: 0 })
    expect(run.slices).toEqual([])
  })
})
