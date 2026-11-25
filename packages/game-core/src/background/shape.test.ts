import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, debugGame, farmAt, KNIGHT } from '../engine/test-kit.ts'
import { shapeProblem } from '../save/validate.ts'
import type { GameState } from '../state/types.ts'
import { isRateFighting } from './rates.ts'

const data = loadTestData()
/** Wall-clock checks run only in `pnpm bench` (serial, vitest.bench.config.ts); the parallel suite skips them. */
const BENCH = process.env.RO_IDLE_BENCH === '1'

/** A Knight fighting by rates on prt_fild08 for ten minutes: rates, an open chunk, a carry. */
function running(): GameState {
  const state = farmAt(addCharacter(debugGame(4), data, KNIGHT).state, data, 'prt_fild08')
  return advance(state, data, 600_000, []).state
}

type Hostile = (background: any, state: any) => void

/** Review fix 6: damaged background records, each of which the shape check must refuse. */
const HOSTILE: Record<string, Hostile> = {
  negativeEnd: (b) => void (b.chunk.endMs = -5),
  endBeforeStart: (b) => void (b.chunk.endMs = b.chunk.startMs),
  paidPastEnd: (b) => void (b.chunk.paidToMs = b.chunk.endMs + 10_000_000),
  paidBeforeStart: (b) => void (b.chunk.paidToMs = b.chunk.startMs - 1),
  chunkTooLong: (b) => void (b.chunk.endMs = b.chunk.startMs + 3_600_001),
  wipeNotAtEnd: (b) => void (b.chunk.wipeAtMs = b.chunk.startMs),
  hugeKills: (b) => void (b.rates.killsPerHour = { 1002: 1e15 }),
  negativeKills: (b) => void (b.rates.killsPerHour = { 1002: -1e6 }),
  hugeExp: (b) => void (b.rates.expPerHour.c1 = { base: 1e300, job: 1e300 }),
  negativeUse: (b) => void (b.rates.usedPerHour = { c1: { 501: -3 } }),
  fractionUnrolled: (b) => void (b.unrolledKills = { 1002: 0.5 }),
  negativeUnrolled: (b) => void (b.unrolledKills = { 1002: -1e9 }),
  hugeUnrolled: (b) => void (b.unrolledKills = { 1002: 1e15 }),
  hugeFightShare: (b) => void (b.rates.fightShare = 1e300),
  negativeFightShare: (b) => void (b.rates.fightShare = -0.5),
  positiveZeny: (b) => void (b.rates.zenyPerHour = 5),
  fractionSeed: (b) => void (b.seed = 0.5),
  negativeSeed: (b) => void (b.seed = -1),
  bigSeed: (b) => void (b.seed = 2 ** 32),
  hugeCarry: (b) => void (b.carry.exp.c1 = { base: 1e20, job: -1e20 }),
  tinySample: (b) => void (b.rates.sampleMs = 1e-300),
  fractionWipes: (b) => void (b.rates.wipes = 0.5),
  moreRunOutWipesThanRunOuts: (b) => void (b.wipeEvidence = { sampledFightMs: 0, wipes: 0, runOuts: 1, runOutWipes: 2 }),
  negativeAnchor: (b) => void (b.anchorMs = -1),
  fightLongerThanSample: (b) => void (b.rates.fightMs = b.rates.sampleMs + 1),
  // Review L7: the bags cut short are whole milliseconds from 1 to the sample's length, like the whole bags.
  cutBagNotAList: (b) => void (b.rates.cutBagMs = 5),
  cutBagZero: (b) => void (b.rates.cutBagMs = [0]),
  cutBagFraction: (b) => void (b.rates.cutBagMs = [1.5]),
  cutBagLongerThanSample: (b) => void (b.rates.cutBagMs = [b.rates.sampleMs + 1])
}

describe('damaged background records (review fix 6)', () => {
  it('the record of a real run passes the shape check', () => {
    const state = running()
    expect(state.parties.p1?.background?.chunk).not.toBeNull()
    expect(shapeProblem(state)).toBeNull()
  })

  for (const [name, mutate] of Object.entries(HOSTILE)) {
    it(`refuses ${name}`, () => {
      const state: any = structuredClone(running())
      mutate(state.parties.p1.background, state)
      expect(shapeProblem(state)).toMatch(/^parties\.p1\.background/)
    })
  }

  it('with the check bypassed, a chunk that ended long ago costs one call, not one per hour since (it used to take seconds)', () => {
    const state: any = structuredClone(running())
    state.clockMs = 1e10
    state.parties.p1.background.chunk = { startMs: 0, endMs: 1, paidToMs: 0, wipeAtMs: null }
    state.parties.p1.background.anchorMs = 0
    const started = performance.now()
    const after = advance(state, data, 1_000, []).state
    if (BENCH) expect(performance.now() - started).toBeLessThan(500)
    expect(after.clockMs).toBe(1e10 + 1_000)
    expect(isRateFighting(after.parties.p1!)).toBe(true)
    expect(after.parties.p1?.background?.chunk?.startMs).toBe(1e10)
  })

  it('with the check bypassed, rates and an anchor from the future are dropped and measured again', () => {
    const state: any = structuredClone(running())
    state.parties.p1.background.rates.measuredAtMs = 9e15
    state.parties.p1.background.anchorMs = 9e15
    const after = advance(state, data, 1_000, []).state
    expect(after.parties.p1?.background?.rates?.measuredAtMs).toBe(state.clockMs)
    expect(after.parties.p1?.background?.anchorMs).toBe(state.clockMs)
  })
})
