import { describe, expect, it } from 'vitest'
import { homunculusRow, newHomunculus } from '../companions/homunculus.ts'
import { withCharacter } from '../companions/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, yieldToWorker } from '../engine/test-kit.ts'
import type { Character, GameState } from '../state/types.ts'
import type { GameEvent } from '../fight/events.ts'
import { advanceByRates } from './apply.ts'
import { catchUp } from './catch-up.ts'
import { chunkEnd } from './chunk.ts'
import { measureRates } from './measure.ts'
import { backgroundProblem } from './shape.ts'
import { potionSwordman } from './test-kit.ts'
import { tuning } from '../tuning.ts'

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

  it('a homunculus alive at the sample end is followed only while the pooled evidence holds less than measureHomunculusLifeMs (2026-12-11)', () => {
    const row = homunculusRow(data, 'Amistr')
    if (row === undefined) throw new Error('no Amistr')
    const start = advance(withCharacter(knightWithLif(), 'c1', { homunculus: newHomunculus(row, 0) }), data, 60_000, [], { collectEvents: false }).state
    const party = start.parties.p1!
    const fresh: GameState = { ...start, parties: { p1: { ...party, background: { ...party.background!, homunculusEvidence: {} } } } }
    const followed = measureRates(fresh, data, 'p1')
    expect(followed.homunculusSample?.c1?.outMs).toBeGreaterThan(followed.sampleMs)
    const known: GameState = { ...start, parties: { p1: { ...party, background: { ...party.background!, homunculusEvidence: { c1: { outMs: tuning.measureHomunculusLifeMs, deaths: 0 } } } } } }
    const plain = measureRates(known, data, 'p1')
    expect(plain.homunculusSample?.c1?.outMs).toBeLessThanOrEqual(plain.sampleMs)
    // No wear either: a plain time out with its deaths.
    expect(Number.isInteger(plain.homunculusSample?.c1?.deaths)).toBe(true)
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

  it('the catch-up summary holds the homunculus exp and levels really gained (and nothing for a party without one)', () => {
    const start = knightWithLif()
    const { state, summary } = catchUp(start, data, 2 * HOUR)
    const gained = homTotal(state.characters.c1) - homTotal(start.characters.c1)
    expect(gained).toBeGreaterThan(0)
    expect(summary.parties.p1?.homunculusExp?.c1).toBeCloseTo(gained, 6)
    const levels = (state.characters.c1?.homunculus?.level ?? 0) - (start.characters.c1?.homunculus?.level ?? 0)
    expect(summary.parties.p1?.homunculusLevels?.c1).toBe(levels)
    let plain = debugGame(5)
    plain = addCharacter(plain, data, { ...KNIGHT, name: 'K1' }).state
    const none = catchUp(farmAt(plain, data, 'pay_dun00'), data, HOUR).summary
    expect(none.parties.p1?.homunculusExp).toBeUndefined()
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
 * Drift: the same party watched (blow by blow) and unwatched (by rates), over several seeds of the game, as
 * drift.test.ts does for the members' exp. On prt_fild08 the Lif is never killed (it tests the exp rate, 2 hours); on
 * pay_dun00 it is killed after a few minutes in every seed and stays down (no town trip): it tests the homunculus
 * deaths by rates. There its exp is the exp of one life, and a life is very uneven between seeds (blow by blow 0.1 to
 * 17 minutes, mean 3.8; by rates an exponential draw of the same mean). Measured 2026-12-11 on 300 seeds: the standard
 * error of the drift of a mean over 30 seeds is 34% (a perfect model fails a 25% check at 30 seeds nearly half the
 * time; blocks of 100 seeds gave +26%, -24% and -26%), over 300 seeds 11%; over 300 seeds the lives agree (3.81 min
 * blow by blow, 3.76 by rates) and the exp is 10% lower by rates. So that case takes 300 seeds, over 1 hour (no life
 * is longer than 40 minutes, and once down the Lif earns nothing more).
 */
describe('homunculus exp drift: rates against blow by blow', () => {
  for (const [map, seeds, hours, limit] of [
    ['prt_fild08', 10, 2, 0.1],
    ['pay_dun00', 300, 1, 0.25]
  ] as const) {
    it(`Knight with a Lif on ${map}, ${seeds} seeds, ${hours} h: mean homunculus exp within ${limit * 100}%, as many down at the end within ${seeds / 5}`, async () => {
      let blow = 0
      let rates = 0
      let blowDown = 0
      let ratesDown = 0
      for (let seed = 1; seed <= seeds; seed++) {
        const start = knightWithLif(seed, map)
        const watched = advance(start, data, hours * HOUR, undefined, { collectEvents: false }).state.characters.c1
        const unwatched = advance(start, data, hours * HOUR, [], { collectEvents: false }).state.characters.c1
        blow += homTotal(watched)
        rates += homTotal(unwatched)
        if (watched?.homunculus?.alive !== true) blowDown++
        if (unwatched?.homunculus?.alive !== true) ratesDown++
        await yieldToWorker()
      }
      const drift = Math.abs(rates - blow) / blow
      console.log(`homunculus drift ${map}: blow ${(blow / seeds).toFixed(0)} rates ${(rates / seeds).toFixed(0)} (${(drift * 100).toFixed(1)}%), down at the end ${blowDown} / ${ratesDown}`)
      expect(blow).toBeGreaterThan(0)
      expect(drift).toBeLessThan(limit)
      expect(Math.abs(blowDown - ratesDown)).toBeLessThanOrEqual(seeds / 5)
    }, 600_000)
  }
})

/** The state with party p1's background record changed. */
function withBackground(state: GameState, change: (bg: NonNullable<GameState['parties'][string]['background']>) => object): GameState {
  const party = state.parties.p1
  if (party?.background === undefined) throw new Error('no background record')
  return { ...state, parties: { ...state.parties, p1: { ...party, background: { ...party.background, ...change(party.background) } } } }
}

/** Minute by minute in the background (the same result as one call): the first minute at whose end the homunculus is down, or null. */
function firstDownMinute(start: GameState, minutes: number): { minute: number | null; state: GameState } {
  let state = start
  for (let minute = 1; minute <= minutes; minute++) {
    state = advance(state, data, 60_000, [], { collectEvents: false }).state
    if (state.characters.c1?.homunculus?.alive !== true) return { minute, state }
  }
  return { minute: null, state }
}

describe('homunculus by rates: review of 194ac10', () => {
  it('item 1: a call ending exactly where the homunculus reaches its next level (and is healed) gives what one call gives, several seeds', async () => {
    const table = data.homunculus.expTable.exp
    let hits = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      await yieldToWorker()
      const fresh = knightWithLif(seed)
      const h = fresh.characters.c1?.homunculus
      if (h == null) throw new Error('no homunculus')
      // Wounded, so the heal at `exp == next` (gainHomunculusExp) shows in the record.
      const start = withCharacter(fresh, 'c1', { homunculus: { ...h, hp: 1 } })
      const target = table[0] ?? 0
      const at = (t: number): GameState => advance(start, data, t, [], { collectEvents: false }).state
      // The first moment its exp reaches `next` of level 1.
      let lo = 1
      let hi = 30 * 60_000
      if (homTotal(at(hi).characters.c1) < target) continue
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        if (homTotal(at(mid).characters.c1) >= target) hi = mid
        else lo = mid + 1
      }
      const split = at(lo)
      const hs = split.characters.c1?.homunculus
      if (hs?.level !== 1 || hs.exp !== target || !hs.alive) continue
      hits++
      const rest = 10 * 60_000
      const twice = advance(split, data, rest, [], { collectEvents: false }).state
      const once = advance(start, data, lo + rest, [], { collectEvents: false }).state
      expect(twice).toEqual(once)
    }
    expect(hits).toBeGreaterThanOrEqual(2)
  }, 300_000)

  it('items 2 and 6: tiny or tampered homunculus evidence never makes chunks shorter than a second', () => {
    const state = advance(knightWithLif(), data, 60_000, [], { collectEvents: false }).state
    const party = state.parties.p1!
    const bg = party.background!
    expect(state.characters.c1?.homunculus?.alive).toBe(true)
    for (const evidence of [{ outMs: 1, deaths: 1 }, { outMs: 500, deaths: 3 }, { outMs: 1, deaths: 1_000_000 }]) {
      const tampered = { ...bg, homunculusEvidence: { c1: evidence } }
      expect(backgroundProblem(tampered, 'bg')).toBeNull()
      expect(chunkEnd(state, data, party, tampered, bg.rates!, state.clockMs) - state.clockMs).toBeGreaterThanOrEqual(1_000)
    }
    expect(backgroundProblem({ ...bg, homunculusEvidence: { c1: { outMs: 1_000, deaths: 2_000_000 } } }, 'bg')).toContain('homunculusEvidence')
  })

  it('item 4: a homunculus dying by rates makes the rates stale; they are measured again without it', async () => {
    let checked = 0
    for (const seed of [1, 2, 3, 4]) {
      await yieldToWorker()
      const { minute, state } = firstDownMinute(knightWithLif(seed), 120)
      if (minute === null) continue
      const bg = state.parties.p1?.background
      expect(bg?.stale).toBe(true)
      const measures = bg?.measures ?? 0
      const later = advance(state, data, HOUR, [], { collectEvents: false }).state.parties.p1?.background
      expect(later?.measures).toBeGreaterThan(measures)
      // Down and no town trip (the Knight drinks nothing): the new rates have no homunculus in them.
      expect(later?.rates?.homunculusExpPerHour?.c1).toBeUndefined()
      checked++
    }
    expect(checked).toBeGreaterThanOrEqual(2)
  }, 300_000)

  it('items 7 and 8: a homunculus down stands up only at a town service; it is then measured, earns exp, and is not measured over and over', async () => {
    let revived = 0
    for (const seed of [1, 2, 3]) {
      await yieldToWorker()
      const base = potionSwordman(data, 'pay_dun00', 30, 30, seed)
      const down = withCharacter(base, 'c1', { homunculus: { ...newHomunculus(lif(), 0), alive: false, hp: 0 } })
      // Its sample: down at the start; no entry unless the sample's town trip brought it back onto the map.
      const sample = measureRates(down, data, 'p1')
      if (sample.homunculusExpPerHour?.c1 === undefined) expect(sample.homunculusSample?.c1).toBeUndefined()
      let state = down
      let wasAlive = false
      let standsAt: number | null = null
      for (let minute = 1; minute <= 120; minute++) {
        const step = advance(state, data, 60_000, [], {})
        const alive = step.state.characters.c1?.homunculus?.alive === true
        if (alive && !wasAlive) {
          expect(step.events.some((event: GameEvent) => event.kind === 'restocked')).toBe(true)
          revived++
          standsAt ??= minute
        }
        wasAlive = alive
        state = step.state
      }
      expect(state.parties.p1?.background?.measures ?? 0).toBeLessThan(60)
      if (standsAt !== null) expect(homTotal(state.characters.c1)).toBeGreaterThan(0)
    }
    expect(revived).toBeGreaterThan(0)
  }, 300_000)

  it('item 8: a wipe and a homunculus death at the same chunk end both happen', () => {
    const state = advance(knightWithLif(), data, 60_000, [], { collectEvents: false }).state
    expect(state.characters.c1?.homunculus?.alive).toBe(true)
    const chunk = state.parties.p1?.background?.chunk
    if (chunk == null) throw new Error('no chunk')
    const endMs = state.clockMs + 1_000
    const both = withBackground(state, () => ({ chunk: { ...chunk, paidToMs: state.clockMs, endMs, wipeAtMs: endMs, homunculusDeath: { ownerId: 'c1', atMs: endMs } } }))
    expect(backgroundProblem(both.parties.p1?.background, 'bg')).toBeNull()
    const after = advance(both, data, 2_000, [], {})
    expect(after.events.some((event) => event.kind === 'partyWiped')).toBe(true)
    expect(after.state.characters.c1?.homunculus?.alive).toBe(false)
    expect(after.state.characters.c1?.hp).toBe(0)
  })

  it('item 8: the shape of chunk.homunculusDeath', () => {
    const state = advance(knightWithLif(), data, 60_000, [], { collectEvents: false }).state
    const bg = state.parties.p1!.background!
    const chunk = bg.chunk!
    expect(backgroundProblem({ ...bg, chunk: { ...chunk, homunculusDeath: { ownerId: 'c1', atMs: chunk.endMs } } }, 'bg')).toBeNull()
    expect(backgroundProblem({ ...bg, chunk: { ...chunk, homunculusDeath: { ownerId: 'c1', atMs: chunk.endMs - 1 } } }, 'bg')).toContain('homunculusDeath')
    expect(backgroundProblem({ ...bg, chunk: { ...chunk, homunculusDeath: { ownerId: 5, atMs: chunk.endMs } } }, 'bg')).toContain('homunculusDeath')
    expect(backgroundProblem({ ...bg, chunk: { ...chunk, homunculusDeath: null } }, 'bg')).toContain('homunculusDeath')
  })

  it('the summary counts only the exp used up to level 99 when a catch-up reaches it (the rest is dropped)', () => {
    const start = knightWithLif()
    const table = data.homunculus.expTable.exp
    const near = { ...start.characters.c1!.homunculus!, level: 98, exp: Math.max(0, (table[97] ?? 0) - 50) }
    const from = withCharacter(start, 'c1', { homunculus: near })
    const { state, summary } = catchUp(from, data, 2 * HOUR)
    expect(state.characters.c1?.homunculus?.level).toBe(99)
    const gained = homTotal(state.characters.c1) - homTotal(from.characters.c1)
    expect(summary.parties.p1?.homunculusExp?.c1).toBeCloseTo(gained, 6)
    expect(summary.parties.p1?.homunculusLevels?.c1).toBe(1)
  })

  it('item 8: a homunculus at level 99 gains nothing by rates (its exp stays 0)', () => {
    const start = knightWithLif()
    const top = { ...start.characters.c1!.homunculus!, level: 99, exp: 0 }
    const after = advanceByRates(withCharacter(start, 'c1', { homunculus: top }), data, 'p1', HOUR).state
    expect(after.characters.c1?.homunculus?.level).toBe(99)
    expect(after.characters.c1?.homunculus?.exp).toBe(0)
  })

  it('item 8: the state given is not changed (copy on write)', () => {
    const start = advance(knightWithLif(), data, 60_000, [], { collectEvents: false }).state
    const copy = structuredClone(start)
    advanceByRates(start, data, 'p1', HOUR)
    advance(start, data, HOUR, [])
    expect(start).toEqual(copy)
  })

  // 100 seeds (2026-12-11): a mean first death over 30 seeds has a standard error of about 30% (see the drift
  // check above), too near the 50% limit; over 100 seeds about 17%. No life is longer than 40 minutes: 1 hour is enough.
  it('item 8: when the homunculus first dies, by rates against blow by blow, 100 seeds', async () => {
    const SEEDS = 100
    let blow = 0
    let rates = 0
    let blowSeen = 0
    let ratesSeen = 0
    for (let seed = 1; seed <= SEEDS; seed++) {
      const start = knightWithLif(seed)
      const watched = advance(start, data, HOUR).events.find((event) => event.kind === 'death' && event.id === 'c1:hom')
      if (watched !== undefined) {
        blow += Math.ceil((watched.atMs - start.clockMs) / 60_000)
        blowSeen++
      }
      const byRates = firstDownMinute(start, 60).minute
      if (byRates !== null) {
        rates += byRates
        ratesSeen++
      }
      await yieldToWorker()
    }
    const blowMean = blow / blowSeen
    const ratesMean = rates / ratesSeen
    console.log(`homunculus first death: blow ${blowMean.toFixed(1)} min (${blowSeen} of ${SEEDS}) | rates ${ratesMean.toFixed(1)} min (${ratesSeen} of ${SEEDS})`)
    expect(Math.abs(blowSeen - ratesSeen)).toBeLessThanOrEqual(SEEDS / 5)
    expect(Math.abs(ratesMean - blowMean) / blowMean).toBeLessThan(0.5)
  }, 600_000)
})
