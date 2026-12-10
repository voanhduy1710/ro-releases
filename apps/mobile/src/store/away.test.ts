import { describe, expect, it } from 'vitest'
import { AWAY_MIN_MS, awayText, durationText, makeUpGap } from './away.ts'
import { createGameLoop } from './game-loop.ts'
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

  it('covers all of a long gap however much work it takes', async () => {
    const r = rig(1_000)
    // 550 slices take 550 s of work, made up too (in 10 slices, whose 10 s are left for the next frame).
    expect(await makeUpGap(33_000_000, r.deps)).toBe(550_000)
    expect(r.reports.at(-1)).toEqual({ awayMs: 33_550_000, coveredMs: 33_550_000, done: true })
  })
})

describe('a catch-up that takes 30 s or more of real time', () => {
  it('makes up the time it took as well, in the same notice and summary', async () => {
    // 60 slices of a second each: the catch-up of an hour takes a minute, which is made up in one more slice.
    const r = rig(1_000)
    const deps = { ...r.deps, beginSummary: () => void r.log.push('beginSummary') }
    const alsoPlayed = await makeUpGap(3_600_000, deps)
    expect(alsoPlayed).toBe(60_000)
    expect(r.log.filter((line) => line === 'beginSummary')).toHaveLength(1)
    // The original gap is sliced exactly as before; the extra minute comes after it.
    expect(r.log.slice(1, 61).every((line) => line === 'skip 60000')).toBe(true)
    expect(r.log.slice(61)).toEqual(['skip 60000', 'clearFeed'])
    expect(r.reports.at(-1)).toEqual({ awayMs: 3_660_000, coveredMs: 3_660_000, done: true })
    const covered = r.reports.map((report) => report?.coveredMs ?? 0)
    expect(covered.every((done, i) => i === 0 || done >= covered[i - 1]!)).toBe(true)
  })

  it('leaves less than 30 s for the next frame: the notice is kept and the game carries on with a short step', async () => {
    // One clock for everything (the wall clock and the work clock), moved by the test and by the work.
    let clock = 0
    const log: string[] = []
    const reports: (AwayReport | null)[] = []
    let summaries = 0
    let frame: (() => void) | null = null
    let gapDone: Promise<unknown> = Promise.resolve()
    const away = {
      step: (ms: number) => void log.push(`step ${ms}`),
      skip: (ms: number) => {
        log.push(`skip ${ms}`)
        clock += 1_000
      },
      beginSummary: () => void (summaries += 1),
      clearFeed: () => undefined,
      setAway: (report: AwayReport | null) => void reports.push(report),
      nowMs: () => clock,
      pause: async () => undefined
    }
    const loop = createGameLoop({
      nowMs: () => clock,
      requestFrame: (callback) => {
        frame = callback
        return 1
      },
      cancelFrame: () => void (frame = null),
      step: (ms) => void log.push(`frame ${ms}`),
      makeUpGap: (gapMs) => {
        const done = makeUpGap(gapMs, away)
        gapDone = done
        return done
      }
    })
    const runFrame = async (afterMs: number): Promise<void> => {
      clock += afterMs
      const callback = frame
      frame = null
      callback?.()
      await gapDone
      await Promise.resolve()
    }
    loop.start()
    await runFrame(3_600_000)
    // The hour took 60 s to work out, and that minute took 1 s more: a second is left for the next frame.
    expect(reports.at(-1)).toEqual({ awayMs: 3_660_000, coveredMs: 3_660_000, done: true })
    const reportsBefore = reports.length
    log.length = 0
    await runFrame(16)
    expect(log).toEqual(['step 1016'])
    await runFrame(16)
    expect(log).toEqual(['step 1016', 'frame 16'])
    expect(summaries).toBe(1)
    expect(reports.length).toBe(reportsBefore)
    expect(loop.owesTime()).toBe(false)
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

  it('never mentions dropped time, even for a report that covered less than the time away', () => {
    const hours = (h: number, min: number): number => h * 3_600_000 + min * 60_000
    const text = awayText({ awayMs: hours(9, 10), coveredMs: hours(6, 2), done: true })
    expect(text).toBe('You were away for 9 h 10 min. Every party carried on meanwhile.')
    expect(text).not.toMatch(/dropped|limit/)
  })

  it('says the party carried on when all of it was', () => {
    expect(awayText({ awayMs: 120_000.4, coveredMs: 120_000, done: true })).toBe('You were away for 2 min. Every party carried on meanwhile.')
  })

  it('shows the progress while it is calculating', () => {
    expect(awayText({ awayMs: 7_200_000, coveredMs: 3_600_000, done: false })).toBe('Away 2 h 00 min. Calculating: 1 h 00 min done…')
  })
})
