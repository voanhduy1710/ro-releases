import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { debugGame, farmAt, play } from '../engine/test-kit.ts'
import { createRng } from '../rng.ts'
import { tuning } from '../tuning.ts'
import { measureRates, measureSeed } from './measure.ts'
import { backgroundSeed, emptyBackground, SEED_PURPOSE } from './rates.ts'
import { plannedNovice, potionSwordman } from './test-kit.ts'

const data = loadTestData()
const PORING = 1002

describe('measureRates (stage 4 Task 6): rates measured from the real fight code', () => {
  it('the same state gives the same rates twice, and measuring does not change the state', () => {
    const state = potionSwordman(data, 'pay_dun00', 40)
    const text = JSON.stringify(state)
    const first = measureRates(state, data, 'p1')
    const second = measureRates(state, data, 'p1')
    expect(second).toEqual(first)
    // The very same state: same object, same random state, nothing inside changed.
    expect(JSON.stringify(state)).toBe(text)
    expect(state.rngState).toBe(JSON.parse(text).rngState)
    // It measured something: kills, exp, potions (the Swordman drinks on pay_dun00).
    expect(Object.values(first.killsPerHour).reduce((a, b) => a + b, 0)).toBeGreaterThan(0)
    expect(first.expPerHour.c1?.base).toBeGreaterThan(0)
    expect(first.sampleMs).toBeGreaterThan(0)
    expect(first.sampleMs).toBeLessThanOrEqual(tuning.measureMaxSimMs)
    expect(first.measuredAtMs).toBe(state.clockMs)
  })

  it('another random state of the game gives another sample', () => {
    const state = potionSwordman(data, 'pay_dun00', 40)
    expect(measureRates({ ...state, rngState: state.rngState + 1 }, data, 'p1')).not.toEqual(measureRates(state, data, 'p1'))
  })

  it('a level 1 Novice with no potions on prt_fild08 kills Porings and does not wipe', () => {
    // Built with a manual 48-point allocation and a Swordman plan for later: a Novice with all of them unspent is
    // weak since monsters join fights (stage 4 Task 3).
    const state = plannedNovice(data, 'prt_fild08')
    expect(state.characters.c1?.baseLevel).toBe(1)
    expect(state.characters.c1?.carried).toEqual({})
    const rates = measureRates(state, data, 'p1')
    expect(rates.killsPerHour[PORING]).toBeGreaterThan(0)
    expect(rates.wipes).toBe(0)
    expect(rates.expPerHour.c1?.base).toBeGreaterThan(0)
    expect(rates.usedPerHour).toEqual({})
  })

  it('the same Novice on in_sphinx4 wipes in the sample, and the sample runs through its wipes', () => {
    const rates = measureRates(plannedNovice(data, 'in_sphinx4'), data, 'p1')
    expect(rates.wipes).toBeGreaterThan(1)
    expect(rates.fightMs).toBeGreaterThan(0)
    expect(rates.fightMs).toBeLessThanOrEqual(rates.sampleMs)
    // A solo Novice dies only in its wipes, and a wipe's deaths are counted at the wipe, not in the rate (stage 4 Task 7).
    expect(rates.deathsPerHour).toBe(0)
  })

  it('items are taken, not only counted: a Swordman with 3 potions runs out, goes to town in the sample and goes on (review fix 1)', () => {
    const state = potionSwordman(data, 'pay_dun00', 30, 3)
    const rates = measureRates(state, data, 'p1')
    expect(rates.tripsPerHour).toBeGreaterThan(0)
    // It drank more than it carried: the town refilled it, and the sample went on to its kills.
    expect(((rates.usedPerHour.c1?.[501] ?? 0) * rates.sampleMs) / 3_600_000).toBeGreaterThan(3)
    expect(Object.values(rates.killsPerHour).reduce((a, b) => a + b, 0) * (rates.sampleMs / 3_600_000)).toBeGreaterThanOrEqual(59.99)
  })

  it('a measurement and a drop roll at the same moment do not share their random source (review fix 7)', () => {
    const party = { ...potionSwordman(data, 'pay_dun00').parties.p1!, background: emptyBackground(12_345) }
    const atMs = 1_234_567
    const seeds = Object.values(SEED_PURPOSE).map((purpose) => backgroundSeed(12_345, 'p1', atMs, purpose))
    expect(new Set(seeds).size).toBe(seeds.length)
    expect(measureSeed(potionSwordman(data, 'pay_dun00'), party, atMs)).toBe(backgroundSeed(12_345, 'p1', atMs, SEED_PURPOSE.measure))
    const draws = (seed: number) => {
      const rng = createRng(seed)
      return [rng.next(), rng.next(), rng.next()]
    }
    expect(draws(backgroundSeed(12_345, 'p1', atMs, SEED_PURPOSE.measure))).not.toEqual(draws(backgroundSeed(12_345, 'p1', atMs, SEED_PURPOSE.drops)))
  })

  it('a party with no map to farm measures nothing', () => {
    let state = debugGame()
    state = play(state, data, { kind: 'createCharacter', name: 'Idle', gender: 'Male', hair: { style: 1, color: 1 } })
    const rates = measureRates(state, data, 'p1')
    expect(rates.killsPerHour).toEqual({})
    expect(rates.expPerHour).toEqual({})
    expect(measureRates(farmAt(state, data, 'prt_fild08'), data, 'nobody').killsPerHour).toEqual({})
  })
})
