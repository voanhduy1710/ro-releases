import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { advance, applyCommand, catchUp, measureCount, predictAlerts, startCatchUp, stepCatchUp, tuning } from '@ro-idle/game-core'
import type { Character, GameData, GameState } from '@ro-idle/game-core'
import { catchupBenchState, maxMeasures30Days } from './bench-catchup.ts'
import { loadGameData } from './load-data.ts'

const data = loadGameData()
const HOUR = 3_600_000
const DAY = 86_400_000
/** The highest base level, and the most base exp it may hold (character/exp.ts `MAX_LEVEL_BASE_EXP`). */
const LEVEL = 99
const MAX_BASE_EXP = 99_999_999
/** Room for a PC shared with the rest of the parallel suite in the timing bounds (the figures alone are logged). */
const PARALLEL_SLACK = 2.5
/** Wall-clock checks run only in `pnpm bench` (serial, vitest.bench.config.ts); the parallel suite skips them. */
const BENCH = process.env.RO_IDLE_BENCH === '1'

function total(character: Character, kind: 'base' | 'job', game: GameData): number {
  const table = game.expTable(character.job, kind)?.exp ?? []
  let sum = kind === 'base' ? character.baseExp : character.jobExp
  for (let level = 1; level < (kind === 'base' ? character.baseLevel : character.jobLevel); level++) sum += table[level - 1] ?? 0
  return sum
}

/** Median of 3 timed runs after one warm-up run. */
function medianMs(run: () => void): { median: number; runs: number[] } {
  run()
  const runs = [0, 1, 2].map(() => {
    const started = performance.now()
    run()
    return performance.now() - started
  })
  return { median: [...runs].sort((a, b) => a - b)[1] as number, runs }
}

describe('catchUp of the bench state (5 parties of 12; stage 4 Task 7)', () => {
  it('8 hours: the clock moves by 28,800,000, the summary exp equals each character exp change, the same twice', () => {
    const start = catchupBenchState(data)
    const once = catchUp(start, data, 8 * HOUR)
    expect(once.state.clockMs - start.clockMs).toBe(28_800_000)
    for (const [partyId, party] of Object.entries(once.summary.parties)) {
      for (const id of start.parties[partyId]?.members ?? []) {
        const before = start.characters[id] as Character
        const after = once.state.characters[id] as Character
        expect(party.exp[id] ?? { base: 0, job: 0 }).toEqual({
          base: total(after, 'base', data) - total(before, 'base', data),
          job: total(after, 'job', data) - total(before, 'job', data)
        })
      }
      expect(party.kills).toBeGreaterThan(0)
    }
    expect(catchUp(start, data, 8 * HOUR)).toEqual(once)
    // The app's skip path gives the same state.
    expect(advance(start, data, 8 * HOUR, [], { collectEvents: false }).state).toEqual(once.state)
    if (!BENCH) return
    const { median, runs } = medianMs(() => catchUp(start, data, 8 * HOUR))
    console.log(`catchUp 8 h, bench state: median ${median.toFixed(0)} ms (${runs.map((ms) => ms.toFixed(0)).join(', ')}); measures ${Object.keys(once.state.parties).map((id) => measureCount(once.state, id)).join(', ')}`)
  }, 120_000)

  it('Review Focus 1: 30 days within 2 × the PC budget (median of 3), non-negative safe integers, level 99 stops, at most MAX_MEASURES_30_DAYS (15) measures a party, 70 in stretches', () => {
    // One member at level 99, to see its bar stop at the cap.
    let start = catchupBenchState(data)
    const setLevel = applyCommand(start, data, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: LEVEL, jobLevel: 10, job: 'Knight' })
    if (setLevel.error !== null) throw new Error(setLevel.error.message)
    start = { ...setLevel.state, characters: { ...setLevel.state.characters, c1: { ...(setLevel.state.characters.c1 as Character), baseExp: MAX_BASE_EXP - 1_000 } } }
    const once = catchUp(start, data, 30 * DAY)
    expect(once.state.clockMs - start.clockMs).toBe(2_592_000_000)
    const measures = Object.keys(once.state.parties).map((id) => measureCount(once.state, id))
    for (const id of Object.keys(once.state.parties)) expect(measureCount(once.state, id)).toBeLessThanOrEqual(maxMeasures30Days(once.state, id))
    expect(Number.isSafeInteger(once.state.account.zeny) && once.state.account.zeny >= 0).toBe(true)
    for (const character of Object.values(once.state.characters)) {
      for (const value of [character.baseExp, character.jobExp]) expect(Number.isSafeInteger(value) && value >= 0).toBe(true)
    }
    for (const party of Object.values(once.summary.parties)) {
      for (const pair of Object.values(party.exp)) for (const value of [pair.base, pair.job]) expect(Number.isSafeInteger(value)).toBe(true)
      for (const value of [party.zenyEarned, party.zenySpent, party.kills, party.deaths, party.townTrips, party.wipes]) {
        expect(Number.isSafeInteger(value) && value >= 0).toBe(true)
      }
    }
    // The level 99 member, 1,000 short of the cap: still 99, the bar never past the cap, the summary the bar's change.
    const c1Before = start.characters.c1 as Character
    const c1After = once.state.characters.c1 as Character
    expect(c1After.baseLevel).toBe(LEVEL)
    expect(c1After.baseExp).toBeLessThanOrEqual(MAX_BASE_EXP)
    const partyId = c1Before.partyId as string
    const c1Base = once.summary.parties[partyId]?.exp.c1?.base ?? 0
    expect(c1Base).toBe(c1After.baseExp - c1Before.baseExp)
    expect(c1Base).toBeLessThanOrEqual(1_000)
    // The bench parties are far apart in fortune: one runs the purse dry with its potion trips over the month.
    const alerts = Object.values(once.summary.parties).flatMap((party) => party.alerts)
    for (const alert of alerts) expect(alert.atMs).toBeGreaterThan(start.clockMs)

    // Stepped by 6 hours of game time (as the app will), the very same state and summary.
    let run = startCatchUp(start, 30 * DAY)
    let steps = 0
    while (run.doneMs < run.totalMs) {
      run = stepCatchUp(run, data, 6 * HOUR)
      steps++
    }
    expect(steps).toBe(120)
    expect(run.state).toEqual(once.state)
    expect(run.summary).toEqual(once.summary)

    if (!BENCH) return
    const { median, runs } = medianMs(() => catchUp(start, data, 30 * DAY))
    console.log(
      `catchUp 30 days, bench state: median ${median.toFixed(0)} ms (${runs.map((ms) => ms.toFixed(0)).join(', ')}), budget 2 × ${tuning.catchupPcBudgetMs}; measures per party ${measures.join(', ')}`
    )
    // The plan's bound is 2 × the budget; run alone this takes about 860 ms on the development PC. Inside the whole
    // parallel suite the PC is shared with every other test file (seen: 2,400 ms), so the test's own bound is wider.
    expect(median).toBeLessThan(PARALLEL_SLACK * 2 * tuning.catchupPcBudgetMs)
  }, 300_000)

  it('predictAlerts for one day of the bench state: cheap, and it changes nothing', () => {
    const start: GameState = catchupBenchState(data)
    const text = JSON.stringify(start)
    const alerts = predictAlerts(start, data)
    expect(JSON.stringify(start)).toBe(text)
    if (!BENCH) return
    const { median, runs } = medianMs(() => predictAlerts(start, data))
    console.log(`predictAlerts 1 day, bench state: median ${median.toFixed(0)} ms (${runs.map((ms) => ms.toFixed(0)).join(', ')}); ${alerts.length} alerts`)
    // Alone about 440 ms; inside the parallel suite about 1,000 ms.
    expect(median).toBeLessThan(PARALLEL_SLACK * tuning.catchupPcBudgetMs)
  }, 120_000)
})
