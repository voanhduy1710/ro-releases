import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { playerFighter } from '../engine/fighter.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { shapeProblem } from '../save/validate.ts'
import type { GameState, Party, PartyBackground, PartyRates } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { measureRates, totalExp } from './measure.ts'
import { emptyBackground } from './rates.ts'
import { plannedNovice, potionSwordman, slowDrainers, spBurners } from './test-kit.ts'

const data = loadTestData()
const MINUTE = 60_000
const HOUR = 3_600_000
const DAY = 24 * HOUR

const p1 = (state: GameState): Party => state.parties.p1!
const background = (state: GameState): PartyBackground => p1(state).background!
const exp = (state: GameState): number =>
  p1(state).members.reduce((sum, id) => sum + totalExp(state.characters[id]!, 'base', data) + totalExp(state.characters[id]!, 'job', data), 0)

function reload(state: GameState): GameState {
  const read = parseSave(serializeSave(state))
  if ('error' in read) throw new Error(read.detail)
  return read.state
}

const withBackground = (state: GameState, change: Partial<PartyBackground>): GameState => ({
  ...state,
  parties: { ...state.parties, p1: { ...p1(state), background: { ...emptyBackground(1), ...p1(state).background, ...change } } }
})

/**
 * Item 307, review finding 2: a party with no sit rule that uses its HP and SP up over hours was paid its first minutes
 * (or its first hour) all night, 35% to 53% more than watched over 8 hours.
 */
describe('a party without a sit rule that uses its HP and SP up slowly (item 307)', () => {
  it('earns the same over 8 hours away as watched', async () => {
    const SEEDS = 4
    let watched = 0
    let away = 0
    for (let seed = 1; seed <= SEEDS; seed++) {
      const start = slowDrainers(data, {}, seed)
      watched += exp(advance(start, data, 8 * HOUR, ['p1'], { collectEvents: false }).state) - exp(start)
      away += exp(advance(start, data, 8 * HOUR, []).state) - exp(start)
      // Lets the test worker's event loop run between seeds (see drift.test.ts).
      await new Promise<void>((resolve) => setImmediate(resolve))
    }
    // 12 seeds: watched 632k +- 7k, away 647k +- 6k; it was 865k away before.
    expect(Math.abs(away / watched - 1)).toBeLessThan(0.12)
  }, 60_000)

  it('its HP and SP really go down while it is away, and it goes on from there when it is watched', () => {
    const start = slowDrainers(data)
    const away = advance(start, data, 3 * HOUR, []).state
    const priest = away.characters.c2!
    const { maxHp, maxSp } = playerFighter(priest, away, data)
    expect(priest.sp).toBeLessThan(maxSp / 4)
    expect(priest.hp).toBeGreaterThan(0)
    expect(priest.hp).toBeLessThan(maxHp)
    const back = advance(away, data, 1, ['p1']).state
    expect(background(back).rates).toBeNull()
    expect(back.characters.c2).toMatchObject({ hp: priest.hp, sp: priest.sp })
  })

  it('runs dry and loses as it does watched, and is then paid at the mean of its whole life: 3 days cost few samples', () => {
    const start = slowDrainers(data, { alone: true })
    const { state, events } = advance(start, data, 3 * DAY, [])
    const wipes = events.filter((e) => e.kind === 'partyWiped')
    expect(wipes.length).toBeGreaterThan(1)
    expect(wipes[0]!.atMs - start.clockMs).toBeGreaterThan(4 * HOUR)
    expect(events.some((e) => e.kind === 'partyHeld')).toBe(false)
    const { rates, wipeEvidence, measures } = background(state)
    expect(rates?.stretch).toBeUndefined()
    expect(rates).toMatchObject({ wipes: 1 })
    // On the map from full to the first wipe.
    expect(Math.abs(rates!.sampleMs - (wipes[0]!.atMs - start.clockMs))).toBeLessThan(MINUTE)
    expect(wipeEvidence.wipes).toBe(1)
    expect(measures).toBeLessThan(40)
  })

  it('one call gives the same state as many calls with a save and a load between them', () => {
    const start = slowDrainers(data)
    const total = 14 * HOUR
    const once = advance(start, data, total, []).state
    const steps = [7 * MINUTE + 3, HOUR, 1, 95 * MINUTE + 17]
    let state = start
    for (let done = 0, n = 0; done < total; n++) {
      const step = Math.min(total - done, steps[n % steps.length]!)
      state = reload(advance(state, data, step, []).state)
      done += step
    }
    expect(state).toEqual(reload(once))
  })

  it('one that nothing hurt in its first minutes is measured in stretches as well', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { state } = advance(slowDrainers(data, { alone: true }, seed), data, MINUTE, [])
      expect(background(state).rates?.stretch).toBeDefined()
    }
  })

  it('a damaged stretch is refused by the shape check', () => {
    const state = advance(slowDrainers(data), data, HOUR, []).state
    expect(shapeProblem(state)).toBeNull()
    const rates = background(state).rates!
    const stretch = rates.stretch!
    expect(stretch.life).toBeDefined()
    const damaged: Record<string, unknown>[] = [
      { untilMs: -1 },
      { untilMs: 0.5 },
      { wipe: 1 },
      { downs: 'c1' },
      { poolsPerHour: { c1: { hp: Infinity, sp: 0 } } },
      { statuses: { c1: { Blessing: { endsAtMs: 'soon', level: 1 } } } },
      { life: { ...stretch.life!, onMapMs: -1 } },
      { life: { ...stretch.life!, exp: { c1: 5 } } }
    ]
    for (const change of damaged) {
      const broken = withBackground(state, { rates: { ...rates, stretch: { ...stretch, ...change } } as PartyRates })
      expect(shapeProblem(broken), JSON.stringify(change)).not.toBeNull()
    }
  })
})

/** Review of item 307, finding 5: the ends of a sample that had no test. */
describe('where a sample of whole cycles ends (item 307)', () => {
  const killsIn = (rates: PartyRates): number => Object.values(rates.killsPerHour).reduce((sum, perHour) => sum + (perHour * rates.sampleMs) / HOUR, 0)

  it('the 90% rule: a party that rests, but not in its first 60 kills, ends there while its HP and SP are nearly full', () => {
    const rates = measureRates(slowDrainers(data, { sit: true, alone: true }), data, 'p1')
    expect(rates.sampleMs).toBeLessThan(10 * MINUTE)
    expect(killsIn(rates)).toBeGreaterThan(tuning.measureMinKills - 0.5)
    expect(killsIn(rates)).toBeLessThan(tuning.measureMinKills + 10)
  })

  it('the limit: below 90% with no rest in sight, the sample ends after an hour on the map', () => {
    const rates = measureRates(slowDrainers(data, { sit: true, tired: true }), data, 'p1')
    expect(rates.sampleMs).toBe(tuning.measureMaxSimMs)
    expect(rates.stretch).toBeUndefined()
  })

  it('the shortcut: enough run-outs seen with no wipe make the sample shorter; one wipe seen takes it away', () => {
    const start = spBurners(data, { sit: false })
    const evidence = { sampledFightMs: HOUR, wipes: 0, runOuts: tuning.measureSafeRunOuts, runOutWipes: 0, wholeCycles: true }
    const safe = measureRates(withBackground(start, { wipeEvidence: evidence }), data, 'p1')
    const lost = measureRates(withBackground(start, { wipeEvidence: { ...evidence, wipes: 1 } }), data, 'p1')
    // No replays of the bag's end, and `measureSafeBags` bags for `measureRunOuts`.
    expect(safe.runOuts).toBe(tuning.measureSafeBags)
    expect(lost.runOuts).toBeGreaterThan(tuning.measureRunOuts * 2)
    expect(safe.sampleMs).toBeLessThan(lost.sampleMs)
  })

  it('parties that are refilled soon, or that rest, are never measured in stretches', () => {
    for (const start of [spBurners(data, { sit: false }), spBurners(data, { sit: true }), potionSwordman(data, 'pay_dun00'), plannedNovice(data, 'prt_fild08'), slowDrainers(data, { sit: true })]) {
      expect(background(advance(start, data, 2 * HOUR, []).state).rates?.stretch).toBeUndefined()
    }
  })
})

describe('the wipe streak by rates (item 307)', () => {
  it('ten minutes of fighting before a wipe end the streak first, as in a watched party', () => {
    const away = advance(slowDrainers(data, { sit: true }), data, MINUTE, []).state
    const { clockMs } = away
    const rates = { ...background(away).rates!, measuredAtMs: clockMs, fightShare: 0.5 }
    const wipeAfter = (ms: number): number => {
      const chunk = { startMs: clockMs, endMs: clockMs + ms, paidToMs: clockMs, wipeAtMs: clockMs + ms }
      const state = withBackground({ ...away, parties: { ...away.parties, p1: { ...p1(away), wipeStreak: 2, wipeFreeFightMs: 0 } } }, { rates, chunk })
      return p1(advance(state, data, ms, []).state).wipeStreak
    }
    expect(wipeAfter(30 * MINUTE)).toBe(1)
    expect(wipeAfter(10 * MINUTE)).toBe(3)
  })
})
