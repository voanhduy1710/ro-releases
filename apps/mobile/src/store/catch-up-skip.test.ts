import { describe, expect, it } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { CATCHUP_SLICE_MS } from './catch-up.ts'
import { createGameStore } from './game-store.ts'

const data = getGameData()
/** Wall-clock checks run only in `pnpm bench` (serial, vitest.bench.config.ts); the parallel suite skips them. */
const BENCH = process.env.RO_IDLE_BENCH === '1'

/** A store with three parties farming, as after a few days of play. */
function farming(seed: number) {
  const store = createGameStore(data, seed)
  const s = store.getState()
  for (const name of ['Ann', 'Bob', 'Cid']) {
    s.dispatch({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 0 }, buildPlan: 'swordman', startingStats: { str: 13, agi: 1, vit: 10, int: 1, dex: 3, luk: 1 } })
    if (name === 'Ann') {
      const state = store.getState().state
      store.setState({ state: { ...state, characters: { ...state.characters, c1: { ...state.characters.c1!, baseLevel: 30 } } } })
    }
  }
  for (const party of ['p1', 'p2', 'p3']) s.dispatch({ kind: 'setPartyMap', partyId: party, map: 'prt_fild08' })
  return store
}

describe('catchUpSkip (stage 4 Task 7): the away path keeps a summary and the same state', () => {
  it('ends 8 hours of time away, in the away path slices, at the very state the old skip path gives', () => {
    const old = farming(5)
    const now = farming(5)
    now.getState().beginAwaySummary()
    const gapMs = 8 * 3_600_000
    let skipMs = 0
    let summaryMs = 0
    for (let done = 0; done < gapMs; done += CATCHUP_SLICE_MS) {
      let at = performance.now()
      old.getState().skip(CATCHUP_SLICE_MS)
      skipMs += performance.now() - at
      at = performance.now()
      now.getState().catchUpSkip(CATCHUP_SLICE_MS)
      summaryMs += performance.now() - at
    }
    expect(now.getState().state).toEqual(old.getState().state)
    const summary = now.getState().awaySummary!
    expect(summary.elapsedMs).toBe(gapMs)
    expect(Object.keys(summary.parties).sort()).toEqual(['p1', 'p2', 'p3'])
    expect(Object.values(summary.parties).some((party) => party.kills > 0)).toBe(true)
    // Measured on the builder's PC (2026-11-24): skip 434 ms, catchUpSkip 421 ms for these 8 hours - the summary costs
    // nothing noticeable, so the slices stay a minute. Not a bench: only a guard against it becoming several times slower.
    console.info(`8 h away, 3 parties: skip ${skipMs.toFixed(0)} ms, catchUpSkip ${summaryMs.toFixed(0)} ms`)
    if (BENCH) expect(summaryMs).toBeLessThan(skipMs * 3 + 500)
  }, 60_000)
})
