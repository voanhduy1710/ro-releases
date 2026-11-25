import { describe, expect, it } from 'vitest'
import { homunculusRow, newHomunculus } from '../companions/homunculus.ts'
import { withCharacter } from '../companions/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, debugGame, farmAt, KNIGHT } from '../engine/test-kit.ts'
import type { Character, GameState } from '../state/types.ts'
import { advanceByRates } from './apply.ts'
import { measureRates } from './measure.ts'
import { backgroundProblem } from './shape.ts'

/**
 * Final review F3: a homunculus earns its exp while its party is unwatched or offline, from the measured rates
 * (`PartyRates.homunculusExpPerHour`), as the members do.
 */

const data = loadTestData()
const HOUR = 3_600_000

function lif() {
  const row = homunculusRow(data, 'Lif')
  if (row === undefined) throw new Error('no Lif')
  return row
}

/** Party p1: a level 60 Knight (c1) with a Lif, on `map` (pay_dun00 by default) looking for its first monster. */
function knightWithLif(seed = 5, map = 'pay_dun00'): GameState {
  let state = debugGame(seed)
  state = addCharacter(state, data, { ...KNIGHT, name: 'K1' }).state
  state = withCharacter(state, 'c1', { homunculus: newHomunculus(lif(), 0) })
  return farmAt(state, data, map)
}

/** All the exp a homunculus has gathered: every level below its own plus its bar. */
function homTotal(character: Character | undefined): number {
  const h = character?.homunculus
  if (h == null) return 0
  const table = data.homunculus.expTable.exp
  let sum = h.exp
  for (let level = 1; level < h.level; level++) sum += table[level - 1] ?? 0
  return sum
}

describe('homunculus exp by rates (final review F3)', () => {
  it('the sample measures the homunculus exp per hour of its owner', () => {
    const rates = measureRates(knightWithLif(), data, 'p1')
    expect(rates.homunculusExpPerHour?.c1).toBeGreaterThan(0)
  })

  it('a party with no homunculus has no homunculus exp in its rates (the record stays as before)', () => {
    let state = debugGame(5)
    state = addCharacter(state, data, { ...KNIGHT, name: 'K1' }).state
    const rates = measureRates(farmAt(state, data, 'pay_dun00'), data, 'p1')
    expect(rates.homunculusExpPerHour).toBeUndefined()
  })

  it('a homunculus gains exp and levels in the background (advanceByRates and advance with nobody watched)', () => {
    const start = knightWithLif()
    const byRates = advanceByRates(start, data, 'p1', HOUR).state
    expect(homTotal(byRates.characters.c1)).toBeGreaterThan(0)
    expect(byRates.characters.c1?.homunculus?.level).toBeGreaterThan(1)
    const unwatched = advance(start, data, HOUR, [], { collectEvents: false }).state
    expect(homTotal(unwatched.characters.c1)).toBeGreaterThan(0)
    expect(unwatched.characters.c1?.homunculus?.level).toBeGreaterThan(1)
  })

  it('a homunculus that is down earns nothing by rates', () => {
    const start = knightWithLif()
    const h = start.characters.c1?.homunculus
    if (h == null) throw new Error('no homunculus')
    const down = withCharacter(start, 'c1', { homunculus: { ...h, alive: false, hp: 0 } })
    const after = advanceByRates(down, data, 'p1', HOUR).state
    expect(homTotal(after.characters.c1)).toBe(0)
  })

  it('in the background, 2 hours in one call equal 120 calls of a minute and 700 odd calls (homunculus exp and level ups included)', () => {
    const start = knightWithLif()
    const once = advance(start, data, 2 * HOUR, [], { collectEvents: false }).state
    let minutes = start
    for (let n = 0; n < 120; n++) minutes = advance(minutes, data, 60_000, [], { collectEvents: false }).state
    expect(minutes).toEqual(once)
    let odd = start
    for (let n = 0; n < 700; n++) odd = advance(odd, data, 10_285, [], { collectEvents: false }).state
    odd = advance(odd, data, 2 * HOUR - 700 * 10_285, [], { collectEvents: false }).state
    expect(odd).toEqual(once)
    expect(once.characters.c1?.homunculus?.level).toBeGreaterThan(1)
  })

  it('rates saved before homunculus exp (no homunculusExpPerHour) are measured again at the next chunk', () => {
    const start = advance(knightWithLif(), data, 60_000, [], { collectEvents: false }).state
    const bg = start.parties.p1?.background
    if (bg == null || bg.rates === null) throw new Error('no rates')
    const { homunculusExpPerHour: _exp, homunculusSample: _sample, ...oldRates } = bg.rates
    const { homunculusEvidence: _evidence, ...oldBg } = bg
    const old: GameState = { ...start, parties: { ...start.parties, p1: { ...start.parties.p1!, background: { ...oldBg, rates: oldRates, chunk: null } } } }
    expect(backgroundProblem(old.parties.p1?.background, 'bg')).toBeNull()
    const after = advance(old, data, 60_000, [], { collectEvents: false }).state
    expect(after.parties.p1?.background?.measures).toBe(bg.measures + 1)
    expect(after.parties.p1?.background?.rates?.homunculusExpPerHour?.c1).toBeGreaterThan(0)
  })

  it('the shape check refuses nonsense homunculus exp in the rates and the carry', () => {
    const bg = advance(knightWithLif(), data, 60_000, [], { collectEvents: false }).state.parties.p1?.background
    if (bg == null || bg.rates === null) throw new Error('no rates')
    expect(backgroundProblem(bg, 'bg')).toBeNull()
    expect(backgroundProblem({ ...bg, rates: { ...bg.rates, homunculusExpPerHour: { c1: -5 } } }, 'bg')).toContain('homunculusExpPerHour')
    expect(backgroundProblem({ ...bg, carry: { ...bg.carry, homunculusExp: { c1: 2 } } }, 'bg')).toContain('homunculusExp')
    expect(backgroundProblem({ ...bg, homunculusEvidence: { c1: { outMs: 0, deaths: 1 } } }, 'bg')).toContain('homunculusEvidence')
  })
})

/**
 * Drift: the same party 2 hours watched (blow by blow) and unwatched (by rates), over several seeds of the game, as
 * drift.test.ts does for the members' exp. On prt_fild08 the Lif is never killed (it tests the exp rate); on pay_dun00
 * it is killed after 1 to 15 minutes in every seed and stays down (no town trip): it tests the homunculus deaths by
 * rates. Its exp there is very uneven between seeds (40 to 3,600), so that case takes 30 seeds and 25%.
 */
describe('homunculus exp drift: rates against blow by blow, 2 hours', () => {
  for (const [map, seeds, limit] of [
    ['prt_fild08', 10, 0.1],
    ['pay_dun00', 30, 0.25]
  ] as const) {
    it(`Knight with a Lif on ${map}, ${seeds} seeds: mean homunculus exp within ${limit * 100}%, as many down at the end within ${seeds / 5}`, () => {
      let blow = 0
      let rates = 0
      let blowDown = 0
      let ratesDown = 0
      for (let seed = 1; seed <= seeds; seed++) {
        const start = knightWithLif(seed, map)
        const watched = advance(start, data, 2 * HOUR, undefined, { collectEvents: false }).state.characters.c1
        const unwatched = advance(start, data, 2 * HOUR, [], { collectEvents: false }).state.characters.c1
        blow += homTotal(watched)
        rates += homTotal(unwatched)
        if (watched?.homunculus?.alive !== true) blowDown++
        if (unwatched?.homunculus?.alive !== true) ratesDown++
      }
      const drift = Math.abs(rates - blow) / blow
      console.log(`homunculus drift ${map}: blow ${(blow / seeds).toFixed(0)} rates ${(rates / seeds).toFixed(0)} (${(drift * 100).toFixed(1)}%), down at the end ${blowDown} / ${ratesDown}`)
      expect(blow).toBeGreaterThan(0)
      expect(drift).toBeLessThan(limit)
      expect(Math.abs(blowDown - ratesDown)).toBeLessThanOrEqual(seeds / 5)
    }, 600_000)
  }
})
