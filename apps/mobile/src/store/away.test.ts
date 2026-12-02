import { describe, expect, it } from 'vitest'
import { AWAY_MIN_MS, awayText, durationText, makeUpGap } from './away.ts'
import type { AwayReport } from './game-store.ts'

/** The pieces `makeUpGap` works with, noting what it does; every engine call costs `costMs` on a fake clock. */
function rig(costMs = 1) {
  let clock = 0
  const log: string[] = []
  const reports: (AwayReport | null)[] = []
  return {
    log,
    reports,
    deps: {
      step: (ms: number) => void log.push(`step ${ms}`),
      skip: (ms: number) => {
        log.push(`skip ${ms}`)
        clock += costMs
      },
      clearFeed: () => void log.push('clearFeed'),
      setAway: (away: AwayReport | null) => void reports.push(away),
      nowMs: () => clock,
      pause: async () => undefined
    }
  }
}

describe('makeUpGap', () => {
  it('credits only unprocessed offline time and reports the actual bank credit', async () => {
    const r = rig(9000)
    const overflow: number[] = []
    await makeUpGap(120_000, { ...r.deps, bankOverflow: ms => { overflow.push(ms); return 30_000 } })
    expect(overflow).toEqual([60_000])
    expect(r.reports.at(-1)).toMatchObject({ awayMs: 120_000, coveredMs: 60_000, bankedMs: 30_000, done: true })
    expect(awayText(r.reports.at(-1)!)).toContain('30 s banked')
  })
  it('plays a short gap at once, with events and without a notice', async () => {
    const r = rig()
    await makeUpGap(AWAY_MIN_MS - 1, r.deps)
    expect(r.log).toEqual([`step ${AWAY_MIN_MS - 1}`])
    expect(r.reports).toEqual([])
  })

  it('makes up a long gap without events, empties the feed and reports', async () => {
    const r = rig()
    await makeUpGap(120_000, r.deps)
    expect(r.log).toEqual(['skip 60000', 'skip 60000', 'clearFeed'])
    expect(r.reports[0]).toEqual({ awayMs: 120_000, coveredMs: 0, done: false })
    expect(r.reports.at(-1)).toEqual({ awayMs: 120_000, coveredMs: 120_000, done: true })
  })

  it('starts a fresh summary before a long gap (stage 4 Task 7), not before a short one', async () => {
    const r = rig()
    const deps = { ...r.deps, beginSummary: () => void r.log.push('beginSummary') }
    await makeUpGap(AWAY_MIN_MS - 1, deps)
    expect(r.log).not.toContain('beginSummary')
    await makeUpGap(60_000, deps)
    expect(r.log.filter((line) => line === 'beginSummary')).toHaveLength(1)
    expect(r.log.indexOf('beginSummary')).toBeLessThan(r.log.indexOf('skip 60000'))
  })

  it('reports less than the time away when the budget runs out', async () => {
    const r = rig(1_000)
    await makeUpGap(33_000_000, r.deps)
    expect(r.reports.at(-1)).toEqual({ awayMs: 33_000_000, coveredMs: 480_000, done: true })
  })
})

describe('the notice', () => {
  it('writes lengths of time', () => {
    expect(durationText(45_900)).toBe('45 s')
    expect(durationText(12 * 60_000)).toBe('12 min')
    expect(durationText(9 * 3_600_000 + 10 * 60_000)).toBe('9 h 10 min')
    expect(durationText(6 * 3_600_000 + 2 * 60_000)).toBe('6 h 02 min')
    expect(durationText(74 * 3_600_000)).toBe('3 d 02 h')
  })

  it('says what was dropped when not all of the time away was calculated', () => {
    const hours = (h: number, min: number): number => h * 3_600_000 + min * 60_000
    expect(awayText({ awayMs: hours(9, 10), coveredMs: hours(6, 2), done: true })).toBe(
      'Away 9 h 10 min: 6 h 02 min of it was worked out before the 8 s time limit for the calculation; the other 3 h 08 min is dropped.'
    )
  })

  it('says the party carried on when all of it was', () => {
    expect(awayText({ awayMs: 120_000.4, coveredMs: 120_000, done: true })).toBe('You were away for 2 min. Every party carried on meanwhile.')
  })

  it('shows the progress while it is calculating', () => {
    expect(awayText({ awayMs: 7_200_000, coveredMs: 3_600_000, done: false })).toBe('Away 2 h 00 min. Calculating: 1 h 00 min done…')
  })
})
