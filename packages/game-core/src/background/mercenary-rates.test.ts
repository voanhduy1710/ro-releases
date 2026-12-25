import { describe, expect, it } from 'vitest'
import { withStorage } from '../companions/test-kit.ts'
import type { MercenaryType } from '../companions/types.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, yieldToWorker } from '../engine/test-kit.ts'
import type { GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { measureRates, totalExp } from './measure.ts'
import { backgroundProblem } from './shape.ts'

/**
 * Owner 2026-12-11 (offline rewards = online rewards): a mercenary dies in the background as in a watched fight. Before,
 * by rates it never died: a grade 1 mercenary on pay_dun00 that dies 12 to 24 times an hour blow by blow cost 14,000
 * zeny an hour by rates against 86,800 to 168,350, its loyalty rose instead of falling, and without `autoRenew` the
 * Knight kept it all hour by rates and earned 26 to 30% more exp than blow by blow.
 */

const data = loadTestData()
const HOUR = 3_600_000
/** The fee of a grade 1 contract (npc/other/mercenary_rent.txt). */
const GRADE_1_FEE = 7_000

/** Party p1: a level 60 Knight (c1) with a mercenary of `grade` and plenty of zeny, on `map`. */
function knightWithMercenary(seed: number, type: MercenaryType, grade: number, autoRenew: boolean, map = 'pay_dun00'): GameState {
  let state = debugGame(seed)
  state = addCharacter(state, data, { ...KNIGHT, name: 'K1' }).state
  state = withStorage(state, {}, 5_000_000)
  const hired = applyCommand(state, data, { kind: 'hireMercenary', characterId: 'c1', type, grade, autoRenew })
  if (hired.error !== null) throw new Error(hired.error.message)
  return farmAt(hired.state, data, map)
}

describe('mercenary deaths by rates: the measurement', () => {
  it('a sample with a mercenary out holds its time out and deaths; with autoRenew it is followed for the whole time', () => {
    const rates = measureRates(knightWithMercenary(1, 'Swordman', 1, true), data, 'p1')
    const seen = rates.mercenarySample?.c1
    expect(seen?.deaths).toBeGreaterThan(0)
    expect(seen?.outMs).toBeGreaterThanOrEqual(tuning.measureHomunculusLifeMs)
    expect(seen?.outMs).toBeLessThanOrEqual(rates.sampleMs + tuning.measureHomunculusLifeMs)
  })

  it('without autoRenew it is followed up to its first death only', () => {
    const seen = measureRates(knightWithMercenary(1, 'Swordman', 1, false), data, 'p1').mercenarySample?.c1
    expect(seen?.deaths).toBe(1)
  })

  it('a party with no mercenary has no mercenary evidence (the record stays as before)', () => {
    let state = debugGame(5)
    state = addCharacter(state, data, { ...KNIGHT, name: 'K1' }).state
    expect(measureRates(farmAt(state, data, 'pay_dun00'), data, 'p1').mercenarySample).toBeUndefined()
  })
})

describe('mercenary deaths by rates: the background', () => {
  it('without autoRenew the mercenary dies and leaves; loyalty falls as blow by blow', () => {
    const start = knightWithMercenary(2, 'Archer', 1, false)
    const after = advance(start, data, HOUR, [], { collectEvents: false }).state.characters.c1
    expect(after?.mercenary ?? null).toBeNull()
    expect(after?.mercenaryOrder ?? null).toBeNull()
    expect(after?.mercenaryLoyalty?.Archer).toBe(0)
  })

  it('with autoRenew a new one is hired after each death, the fee paid', () => {
    const start = knightWithMercenary(2, 'Swordman', 1, true)
    const after = advance(start, data, HOUR, [], { collectEvents: false }).state
    expect(after.characters.c1?.mercenary ?? null).not.toBeNull()
    // Two contract ends an hour without deaths; far more hires with them.
    expect(start.account.zeny - after.account.zeny).toBeGreaterThan(5 * GRADE_1_FEE)
  })

  it('1 hour in one call equals 60 calls of a minute (deaths, hires, loyalty, exp)', () => {
    const start = knightWithMercenary(3, 'Archer', 1, true)
    const once = advance(start, data, HOUR, [], { collectEvents: false }).state
    let minutes = start
    for (let n = 0; n < 60; n++) minutes = advance(minutes, data, 60_000, [], { collectEvents: false }).state
    expect(minutes).toEqual(once)
  })

  it('the shape check refuses nonsense mercenary evidence and a mercenary death off the chunk end', () => {
    const bg = advance(knightWithMercenary(4, 'Swordman', 1, true), data, 60_000, [], { collectEvents: false }).state.parties.p1?.background
    if (bg == null || bg.rates === null || bg.chunk === null) throw new Error('no rates')
    expect(backgroundProblem(bg, 'bg')).toBeNull()
    expect(bg.mercenaryEvidence?.c1).toBeDefined()
    expect(backgroundProblem({ ...bg, mercenaryEvidence: { c1: { outMs: 0, deaths: 1 } } }, 'bg')).toContain('mercenaryEvidence')
    expect(backgroundProblem({ ...bg, rates: { ...bg.rates, mercenarySample: { c1: { outMs: 5, deaths: -1 } } } }, 'bg')).toContain('mercenarySample')
    expect(backgroundProblem({ ...bg, chunk: { ...bg.chunk, mercenaryDeath: { ownerId: 'c1', atMs: bg.chunk.endMs } } }, 'bg')).toBeNull()
    expect(backgroundProblem({ ...bg, chunk: { ...bg.chunk, mercenaryDeath: { ownerId: 'c1', atMs: bg.chunk.endMs - 1 } } }, 'bg')).toContain('mercenaryDeath')
  })

  it('a second member whose mercenary is hired after the measurement has its rates measured again (review of the branch)', () => {
    let state = knightWithMercenary(6, 'Swordman', 1, true)
    state = addCharacter(state, data, { ...KNIGHT, name: 'K2' }).state
    const assign = applyCommand(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    if (assign.error !== null) throw new Error(assign.error.message)
    state = assign.state
    expect(state.parties.p1?.members).toContain('c2')
    const measured = advance(state, data, 60_000, [], { collectEvents: false }).state
    const bg = measured.parties.p1?.background
    if (bg == null || bg.rates === null) throw new Error('no rates')
    expect(bg.rates.mercenarySample?.c2).toBeUndefined()
    const merc = measured.characters.c1!.mercenary!
    const c2 = { ...measured.characters.c2!, mercenary: { ...merc, contractEndsAtMs: measured.clockMs + 1_800_000 }, mercenaryOrder: measured.characters.c1!.mercenaryOrder ?? null }
    const hired: GameState = { ...measured, characters: { ...measured.characters, c2 } }
    // At the open chunk's end (chunks may outlast a call), at most `rateChunkMaxMs` later.
    const after = advance(hired, data, tuning.rateChunkMaxMs, [], { collectEvents: false }).state
    expect(after.parties.p1?.background?.measures).toBeGreaterThan(bg.measures)
    expect(after.parties.p1?.background?.rates?.mercenarySample?.c2).toBeDefined()
  })

  it('rates measured with no mercenary out are measured again once one is out (an old save, or one hired since)', () => {
    const start = advance(knightWithMercenary(5, 'Swordman', 1, true), data, 60_000, [], { collectEvents: false }).state
    const bg = start.parties.p1?.background
    if (bg == null || bg.rates === null) throw new Error('no rates')
    const { mercenarySample: _sample, ...oldRates } = bg.rates
    const { mercenaryEvidence: _evidence, ...oldBg } = bg
    const old: GameState = { ...start, parties: { ...start.parties, p1: { ...start.parties.p1!, background: { ...oldBg, rates: oldRates, chunk: null } } } }
    expect(backgroundProblem(old.parties.p1?.background, 'bg')).toBeNull()
    const after = advance(old, data, 60_000, [], { collectEvents: false }).state
    expect(after.parties.p1?.background?.measures).toBe(bg.measures + 1)
    expect(after.parties.p1?.background?.rates?.mercenarySample?.c1).toBeDefined()
  })
})

/**
 * Drift: the same party 1 hour watched (blow by blow) and unwatched (by rates), measured 2026-12-11 on 40 seeds:
 * Swordman / Archer grade 1 with autoRenew died 12.3 / 24.5 times an hour blow by blow, 12.4 / 23.5 by rates (the
 * fees within 5%); without autoRenew the Knight's exp was within 6%. Grade 5 mercenaries never die there and match.
 */
describe('mercenary drift: rates against blow by blow, 1 hour, pay_dun00', () => {
  const SEEDS = 30
  for (const type of ['Swordman', 'Archer'] as const) {
    it(`grade 1 ${type} with autoRenew, ${SEEDS} seeds: zeny spent within 15%, loyalty the same`, async () => {
      let blow = 0
      let rates = 0
      for (let seed = 1; seed <= SEEDS; seed++) {
        const start = knightWithMercenary(seed, type, 1, true)
        const watched = advance(start, data, HOUR, undefined, { collectEvents: false }).state
        const unwatched = advance(start, data, HOUR, [], { collectEvents: false }).state
        blow += start.account.zeny - watched.account.zeny
        rates += start.account.zeny - unwatched.account.zeny
        expect(unwatched.characters.c1?.mercenaryLoyalty?.[type]).toBe(watched.characters.c1?.mercenaryLoyalty?.[type])
        await yieldToWorker()
      }
      console.log(`mercenary ${type} autoRenew: zeny blow ${(blow / SEEDS).toFixed(0)} rates ${(rates / SEEDS).toFixed(0)}`)
      expect(Math.abs(rates - blow) / blow).toBeLessThan(0.15)
    }, 600_000)

    it(`grade 1 ${type} without autoRenew, ${SEEDS} seeds: the Knight's base exp within 10%, the mercenary gone in both`, async () => {
      let blow = 0
      let rates = 0
      for (let seed = 1; seed <= SEEDS; seed++) {
        const start = knightWithMercenary(seed, type, 1, false)
        const before = totalExp(start.characters.c1!, 'base', data)
        const watched = advance(start, data, HOUR, undefined, { collectEvents: false }).state.characters.c1!
        const unwatched = advance(start, data, HOUR, [], { collectEvents: false }).state.characters.c1!
        blow += totalExp(watched, 'base', data) - before
        rates += totalExp(unwatched, 'base', data) - before
        expect(watched.mercenary ?? null).toBeNull()
        expect(unwatched.mercenary ?? null).toBeNull()
        await yieldToWorker()
      }
      console.log(`mercenary ${type} no autoRenew: Knight exp blow ${(blow / SEEDS).toFixed(0)} rates ${(rates / SEEDS).toFixed(0)}`)
      expect(Math.abs(rates - blow) / blow).toBeLessThan(0.1)
    }, 600_000)
  }

  it('grade 5 Swordman with autoRenew (never killed there), 10 seeds: zeny and loyalty the same, exp within 5%', async () => {
    let blow = 0
    let rates = 0
    for (let seed = 1; seed <= 10; seed++) {
      const start = knightWithMercenary(seed, 'Swordman', 5, true)
      const before = totalExp(start.characters.c1!, 'base', data)
      const watched = advance(start, data, HOUR, undefined, { collectEvents: false }).state
      const unwatched = advance(start, data, HOUR, [], { collectEvents: false }).state
      expect(unwatched.account.zeny).toBe(watched.account.zeny)
      expect(unwatched.characters.c1?.mercenaryLoyalty?.Swordman).toBe(watched.characters.c1?.mercenaryLoyalty?.Swordman)
      blow += totalExp(watched.characters.c1!, 'base', data) - before
      rates += totalExp(unwatched.characters.c1!, 'base', data) - before
      await yieldToWorker()
    }
    expect(Math.abs(rates - blow) / blow).toBeLessThan(0.05)
  }, 600_000)
})
