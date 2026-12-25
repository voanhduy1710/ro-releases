import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { advance, measureCount, type GameState } from '@ro-idle/game-core'
import { benchCatchup, CATCHUP_MAPS, catchupBenchState, formatCatchup, maxMeasures30Days } from './bench-catchup.ts'
import { loadGameData } from './load-data.ts'

const data = loadGameData()
const DAY = 86_400_000
/** Wall-clock checks run only in `pnpm bench` (serial, vitest.bench.config.ts); the parallel suite skips them. */
const BENCH = process.env.RO_IDLE_BENCH === '1'

describe('pnpm sim bench-catchup (stage 4 Task 6, risk 1)', () => {
  it('builds five parties of twelve on five maps', () => {
    const state = catchupBenchState(data)
    const parties = Object.values(state.parties)
    expect(parties.map((party) => party.members.length)).toEqual([12, 12, 12, 12, 12])
    expect(parties.map((party) => party.targetMap)).toEqual([...CATCHUP_MAPS])
  })

  it.skipIf(!BENCH)('catches up 8 hours of them through advanceByRates within the PC budget (median of 3 runs)', () => {
    const start = catchupBenchState(data)
    // One run first to warm the JIT (the CLI's single run pays for that too, and still is within the budget).
    benchCatchup(data, () => performance.now(), start)
    const runs = [0, 1, 2].map(() => benchCatchup(data, () => performance.now(), start))
    const bench = runs[0]!
    for (const run of runs) console.log(formatCatchup(run))
    const median = runs.map((run) => run.ms).sort((a, b) => a - b)[1] as number
    expect(bench.parties).toBe(5)
    // Budget 1,200 ms (CATCHUP_8H_BUDGET_MS): owner 2026-11-30, after the middle reuse setting (was 1,000 ms).
    expect(bench.budgetMs).toBe(1200)
    expect(median).toBeLessThanOrEqual(bench.budgetMs)
    // The same every time; every party was measured at least once, and some again after level ups; the clock is the caller's.
    expect(runs[1]?.state).toEqual(bench.state)
    for (const id of Object.keys(bench.state.parties)) expect(measureCount(bench.state, id)).toBeGreaterThanOrEqual(1)
    expect(bench.measures).toBeGreaterThan(5)
    expect(bench.state.clockMs).toBe(start.clockMs)
  }, 60_000)
})

describe('30 days of the bench state through advance (review fix 5: the reuse window is in the state)', () => {
  function inSteps(state: GameState, totalMs: number, steps: readonly number[]): GameState {
    let done = 0
    for (let n = 0; done < totalMs; n++) {
      const step = Math.min(totalMs - done, steps[n % steps.length] as number)
      state = advance(state, data, step, [], { collectEvents: false }).state
      done += step
    }
    return state
  }

  it('one call equals 540 calls of 80 minutes equals irregular calls, the whole state; at most MAX_MEASURES_30_DAYS (15) measurements per party, 70 in stretches', () => {
    const start = catchupBenchState(data)
    const once = advance(start, data, 30 * DAY, [], { collectEvents: false }).state
    expect(once.clockMs).toBe(start.clockMs + 30 * DAY)
    expect(inSteps(start, 30 * DAY, [80 * 60_000])).toEqual(once)
    expect(inSteps(start, 30 * DAY, [1, 7 * 60_000 + 3, 5 * 3_600_000, 999, 2 * DAY + 17])).toEqual(once)
    const measures = Object.keys(once.parties).map((id) => measureCount(once, id))
    console.log(`30 days: measurements per party ${measures.join(', ')}`)
    for (const id of Object.keys(once.parties)) expect(measureCount(once, id)).toBeLessThanOrEqual(maxMeasures30Days(once, id))
    // Every exp and the zeny stay non-negative safe integers.
    expect(Number.isSafeInteger(once.account.zeny) && once.account.zeny >= 0).toBe(true)
    for (const character of Object.values(once.characters)) {
      expect(Number.isSafeInteger(character.baseExp) && character.baseExp >= 0).toBe(true)
      expect(Number.isSafeInteger(character.jobExp) && character.jobExp >= 0).toBe(true)
    }
  }, 300_000)
})
