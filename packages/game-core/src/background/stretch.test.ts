import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { playerFighter } from '../engine/fighter.ts'
import { play } from '../engine/test-kit.ts'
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
    expect(rates).toMatchObject({ wipes: 1, stretch: { whole: { lives: [{ wiped: true }] }, wipe: true } })
    expect(rates!.stretch!.life).toBeUndefined()
    // On the map from full to the first wipe.
    expect(Math.abs(rates!.sampleMs - (wipes[0]!.atMs - start.clockMs))).toBeLessThan(MINUTE)
    // Its wipes come at the end of each life, never drawn.
    expect(wipeEvidence.wipes).toBe(0)
    expect(measures).toBeLessThan(40)
  })

  it('one that wears out about once an hour loses as regularly as watched, so it is never held in town', async () => {
    const SEEDS = 10
    let watched = 0
    let away = 0
    const gaps: number[] = []
    for (let seed = 1; seed <= SEEDS; seed++) {
      const start = slowDrainers(data, { level60: true }, seed)
      const run = advance(start, data, DAY, [])
      expect(run.events.filter((e) => e.kind === 'partyHeld'), `seed ${seed}`).toEqual([])
      const losses = run.events.filter((e) => e.kind === 'partyWiped').map((e) => e.atMs)
      losses.forEach((atMs, n) => gaps.push(atMs - (losses[n - 1] ?? start.clockMs)))
      if (seed <= 3) {
        watched += exp(advance(start, data, DAY, ['p1'], { collectEvents: false }).state) - exp(start)
        away += exp(run.state) - exp(start)
      }
      await new Promise<void>((resolve) => setImmediate(resolve))
    }
    // Watched: 245 losses in 10 seeds, 20 to 126 minutes apart, the middle one 58.
    expect(gaps.length).toBeGreaterThan(SEEDS * 15)
    expect(Math.min(...gaps)).toBeGreaterThan(12 * MINUTE)
    expect(Math.abs(away / watched - 1)).toBeLessThan(0.15)
  }, 60_000)

  it('in a life paid at the mean, HP goes down to the wipe at its end, and the time lived is kept by a save, a command and watching', () => {
    let state = advance(slowDrainers(data, { level60: true }), data, MINUTE, []).state
    while (background(state).rates?.stretch?.whole === undefined) state = advance(state, data, 10 * MINUTE, []).state
    // Into the next life (the town comes first), to half of it.
    while (!(background(state).rates!.stretch!.untilMs > state.clockMs)) state = advance(state, data, MINUTE, []).state
    const stretch = background(state).rates!.stretch!
    const { ms } = stretch.whole!
    state = advance(state, data, stretch.untilMs - Math.floor(ms / 2) - state.clockMs, []).state
    const knight = state.characters.c1!
    const { maxHp } = playerFighter(knight, state, data)
    expect(knight.hp / maxHp).toBeGreaterThan(0.45)
    expect(knight.hp / maxHp).toBeLessThan(0.55)
    const wipeAfter = (from: GameState): number => advance(from, data, 5 * HOUR, []).events.find((e) => e.kind === 'partyWiped')!.atMs - from.clockMs
    expect(wipeAfter(reload(state))).toBe(Math.floor(ms / 2))
    const commanded = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [] })
    expect(commanded.characters.c1!.hp).toBe(knight.hp)
    expect(wipeAfter(commanded)).toBeLessThan(ms)
    const watched = advance(state, data, 1, ['p1']).state
    expect(background(watched).rates).toBeNull()
    expect(watched.characters.c1!.hp).toBe(knight.hp)
    expect(wipeAfter(watched)).toBeLessThan(ms)
  })

  it('its next lives are as long as those seen and end as they did: short ones hold it in town, one that ended in a trip makes no loss', () => {
    let state = advance(slowDrainers(data, { level60: true }), data, MINUTE, []).state
    while (background(state).rates?.stretch?.whole === undefined) state = advance(state, data, 10 * MINUTE, []).state
    const { rates } = background(state)
    const after = (lives: { ms: number; wiped: boolean }[]) => {
      const stretch = { ...rates!.stretch!, untilMs: state.clockMs, whole: { ...rates!.stretch!.whole!, lives } }
      return advance(withBackground(state, { rates: { ...rates!, stretch }, chunk: null }), data, 5 * HOUR, []).events
    }
    const kinds = (lives: { ms: number; wiped: boolean }[], kind: string): number => after(lives).filter((e) => e.kind === kind).length
    expect(kinds([{ ms: 12 * MINUTE, wiped: true }], 'partyHeld')).toBe(1)
    expect(kinds([{ ms: 50 * MINUTE, wiped: true }], 'partyHeld')).toBe(0)
    expect(kinds([{ ms: 50 * MINUTE, wiped: true }], 'partyWiped')).toBeGreaterThan(3)
    expect(kinds([{ ms: 50 * MINUTE, wiped: false }], 'partyWiped')).toBe(0)
  })

  it('the time already lived is kept when it is watched for a moment: it loses about as often', () => {
    const lossesIn = (watchEvery: number): number => {
      let state = slowDrainers(data, { level60: true }, 2)
      let losses = 0
      for (let at = 0; at < DAY; at += watchEvery) {
        const run = advance(state, data, watchEvery - 1, [])
        const seen = advance(run.state, data, 1, ['p1'])
        state = seen.state
        losses += [...run.events, ...seen.events].filter((e) => e.kind === 'partyWiped').length
      }
      return losses
    }
    expect(lossesIn(30 * MINUTE)).toBeGreaterThan(12)
  }, 60_000)

  it.each([
    ['one that lives for hours', { }, 14 * HOUR],
    ['one that lives about an hour', { level60: true }, 14 * HOUR]
  ])('one call gives the same state as many calls with a save and a load between them: %s', (_name, options, total) => {
    const start = slowDrainers(data, options)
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

  it('a damaged life pays no more than ordinary rates may, and the save made after it still loads', () => {
    const start = advance(slowDrainers(data, { level60: true }), data, 6 * MINUTE, []).state
    const { rates } = background(start)
    const huge = Number.MAX_SAFE_INTEGER
    const life = { ...rates!.stretch!.life!, onMapMs: MINUTE, fightMs: huge, exp: { c1: { base: huge, job: -huge } }, kills: { 1002: huge }, used: { c1: { 501: huge } }, zeny: -huge, deaths: huge }
    const damaged = reload(withBackground(start, { rates: { ...rates!, stretch: { ...rates!.stretch!, life } } }))
    let state = damaged
    while (background(state).rates?.stretch?.whole === undefined) state = advance(state, data, 10 * MINUTE, []).state
    const after = background(state).rates!
    expect(after.expPerHour.c1).toEqual({ base: tuning.maxExpPerHour, job: -tuning.maxExpPerHour })
    expect(after.killsPerHour[1002]).toBe(tuning.maxCountPerHour)
    expect(reload(state)).toEqual(state)
  })

  it('a stretch that ends far in the future ends where the longest one could, with nothing refused or lost', () => {
    const start = advance(slowDrainers(data), data, HOUR, []).state
    const { rates } = background(start)
    const damaged = reload(withBackground(start, { rates: { ...rates!, stretch: { ...rates!.stretch!, untilMs: Number.MAX_SAFE_INTEGER } } }))
    const next = advance(damaged, data, 1, []).state
    expect(background(next).rates!.stretch!.untilMs).toBeLessThan(start.clockMs + 2 * HOUR)
    expect(exp(next)).toBeGreaterThanOrEqual(exp(start))
    expect(background(advance(next, data, 8 * HOUR, []).state).measures).toBeGreaterThan(background(start).measures + 4)
    // One that is right is left as it is.
    expect(background(advance(start, data, 1, []).state).rates!.stretch!.untilMs).toBe(rates!.stretch!.untilMs)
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
      { whole: { ms: HOUR, lives: [], lost: {} } },
      { whole: { ms: HOUR, lives: [{ ms: HOUR, wiped: true }], lost: { c1: { hp: -1, sp: 0 } } } },
      { seen: { lives: [{ ms: 0, wiped: true }], sum: stretch.life!, lost: {} } },
      { seen: { lives: [{ ms: HOUR, wiped: true }], sum: 5, lost: {} } },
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
