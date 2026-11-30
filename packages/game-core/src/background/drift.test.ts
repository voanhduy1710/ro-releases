import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import type { GameEvent } from '../fight/events.ts'
import type { Character } from '../state/types.ts'
import { advanceByRates } from './apply.ts'
import { potionSwordman } from './test-kit.ts'

const data = loadTestData()
const HOUR = 3_600_000
const SEEDS = 20
/**
 * The level 30 8-hour case runs 100 seeds, in `pnpm bench` (serial, RO_IDLE_BENCH=1) only. Whether and when a party is
 * held after three wipes in a row varies so much that the mean exp of 20 seeds has a standard error of about 22% there
 * (blocks of 20 seeds from -30% to +24% around a model with no bias over 200 seeds), so 20 seeds could not tell a
 * right model from a wrong one at 15% (integration-s5 review of the rates' wipes, coordinator's call). Everything
 * else stays in the normal suite and is skipped in the bench run.
 */
const LONG_SEEDS = 100
const BENCH = process.env.RO_IDLE_BENCH === '1'
/*
 * Noise check (2026-11-25, after review L7): a 20-seed block of the level 30 pay_dun00 2-hour case has a standard
 * error of about 9% on exp, so the 15% limit is under 2 standard errors there and about 1 block in 12 fails by chance
 * (seeds 41-60 gave -15.5%; 4 of 50 blocks went past 15%). Over seeds 1-1000 the same case is exp -1.8% (SE 1.3%),
 * kills -0.2%: no bias to fix. Other cases, seeds from 1:
 * - level 40, 300 seeds: exp +0.3% (SE 0.7%);
 * - prt_fild08, 300 seeds: exp +2.8% (SE 0.6%), kills +2.4%: a small but real over-payment, not explained yet, well
 *   inside its 10% limit;
 * - the level 30 8-hour case, 500 seeds (1-100 among them, the fitted ones): exp -8.7% (SE 4.5%), kills -6.8%: a
 *   borderline under-payment, not cleared. Six vs eight first bags (`measureFirstRunOuts`) moved it +4.0% (SE 3.8%),
 *   measuring stale rates at once +5.6% (SE 3.8%): neither shown to be the cause.
 *   Root cause (2026-11-30, docs/superpowers/plans/2026-11-30-catchup-8h-rootcause.md): over seeds 1-2000 the case
 *   is exp -6.7% (SE 2.3%), kills -4.8%, a real bias. Exp per hour on the map is +2.1%; the loss is holds (held
 *   share 0.835 vs 0.781, all after hour 4). Stale rates from a lower level, kept by the then growing reuse window
 *   (`rateReuseGrowth` 2), drink 7% too many potions per hour on the map, so the party runs out and wipes more often.
 *   With growth 0 the gap is -3.4% (SE 2.3%) but 59 measures in 30 days and an 8-hour catch-up past its budget;
 *   with growth 1 it is -3.6% (SE 2.3%), within the budgets. Owner's call (2026-11-30): growth 1. Held out, seeds
 *   2001-2500: exp -0.9% (SE 4.7%) at growth 2, +1.3% (SE 4.6%) at growth 1, held share 0.832 / 0.808 against 0.796
 *   blow by blow; the bench's seeds 1-100 -12.6% / -10.4%. 2 hours (growth 2 / 0): level 30 pay_dun00 seeds
 *   1001-1300 +3.7% / +3.3%; level 40 (301-600) +0.4% and prt_fild08 (301-600) +3.4%, unchanged (they do not level
 *   into stale rates). The limits here stay as they are.
 * One held-out block past its limit is therefore not by itself a model fault; check a few hundred seeds first.
 */
/**
 * The first seed of every run (default 1). The model was fixed against seeds 1-20 (2 h) and 1-100 (8 h); a held-out
 * check runs other seeds with the same limits, e.g. `RO_IDLE_DRIFT_FIRST_SEED=101` (review R4).
 */
const FIRST_SEED = Number(process.env.RO_IDLE_DRIFT_FIRST_SEED || 1)
if (!Number.isSafeInteger(FIRST_SEED) || FIRST_SEED < 1) throw new Error(`RO_IDLE_DRIFT_FIRST_SEED must be a whole number from 1, got ${process.env.RO_IDLE_DRIFT_FIRST_SEED}`)

/** All the base exp a character has gathered (every level below its own plus its bar). */
function totalBaseExp(character: Character): number {
  const table = data.expTable(character.job, 'base')?.exp ?? []
  let sum = character.baseExp
  for (let level = 1; level < character.baseLevel; level++) sum += table[level - 1] ?? 0
  return sum
}

const count = (events: GameEvent[], kind: GameEvent['kind']): number => events.filter((e) => e.kind === kind).length

type Means = { exp: number; kills: number; trips: number; wipes: number }

/**
 * Lets the test worker's event loop run between seeds. A loop that blocks it for over a minute (the 8-hour case
 * takes about 80 s) makes vitest's worker RPC time out ("Timeout calling onTaskUpdate"), which fails `pnpm test`
 * even though every test passed.
 */
const yieldToWorker = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

/**
 * Risk 2 of the stage 4 plan: the same party advanced 2 hours blow by blow and by rates, over 20 seeds of the game.
 * Blow by blow, a kill is an `exp` event of the one member; by rates, the kills paid are in `backgroundProgress`.
 * A town trip is a `restocked` event (after a restock trip or a wipe).
 */
async function compare(map: string, level: number): Promise<{ blow: Means; rates: Means }> {
  const blow: Means = { exp: 0, kills: 0, trips: 0, wipes: 0 }
  const rates: Means = { exp: 0, kills: 0, trips: 0, wipes: 0 }
  for (let seed = FIRST_SEED; seed < FIRST_SEED + SEEDS; seed++) {
    const start = potionSwordman(data, map, level, 30, seed)
    const before = totalBaseExp(start.characters.c1 as Character)
    const watched = advance(start, data, 2 * HOUR)
    const measured = advanceByRates(start, data, 'p1', 2 * HOUR)
    blow.exp += totalBaseExp(watched.state.characters.c1 as Character) - before
    rates.exp += totalBaseExp(measured.state.characters.c1 as Character) - before
    blow.kills += watched.events.filter((e) => e.kind === 'exp' && e.base > 0).length
    for (const e of measured.events) if (e.kind === 'backgroundProgress') for (const n of Object.values(e.kills)) rates.kills += n
    blow.trips += count(watched.events, 'restocked')
    rates.trips += count(measured.events, 'restocked')
    blow.wipes += count(watched.events, 'partyWiped')
    rates.wipes += count(measured.events, 'partyWiped')
    await yieldToWorker()
  }
  const mean = (m: Means): Means => ({ exp: m.exp / SEEDS, kills: m.kills / SEEDS, trips: m.trips / SEEDS, wipes: m.wipes / SEEDS })
  return { blow: mean(blow), rates: mean(rates) }
}

const drift = (a: number, b: number): number => Math.abs(b - a) / a

describe('drift (risk 2): rates against blow by blow, 2 hours, 20 seeds each', () => {
  // The plan's scenario: a level 30 Swordman with potions on pay_dun00. Since monsters join fights (stage 4 Task 3)
  // it wipes about twice in 2 hours blow by blow and is sometimes held; it is kept as the plan wrote it, and two
  // scenarios where the party lives are added: level 40 (occasional wipes) and level 30 on prt_fild08 (none).
  // Review fix 1: the limit stays 10% where the party (nearly) survives; the plan's own scenario (level 30 on
  // pay_dun00) wipes about twice and is often held within the 2 hours, and gets the 15% of the 8-hour wipe test below.
  for (const [map, level, limit] of [
    ['pay_dun00', 30, 0.15],
    ['pay_dun00', 40, 0.1],
    ['prt_fild08', 30, 0.1]
  ] as const) {
    it.skipIf(BENCH)(`level ${level} Swordman with potions on ${map}: mean base exp and kills within ${limit * 100}%, town trips within 1`, async () => {
      const { blow, rates } = await compare(map, level)
      console.log(
        `drift ${map} L${level}: blow exp ${blow.exp.toFixed(0)} kills ${blow.kills.toFixed(1)} trips ${blow.trips.toFixed(2)} wipes ${blow.wipes.toFixed(2)}` +
          ` | rates exp ${rates.exp.toFixed(0)} kills ${rates.kills.toFixed(1)} trips ${rates.trips.toFixed(2)} wipes ${rates.wipes.toFixed(2)}` +
          ` | exp ${(drift(blow.exp, rates.exp) * 100).toFixed(1)}% kills ${(drift(blow.kills, rates.kills) * 100).toFixed(1)}%`
      )
      expect(blow.kills).toBeGreaterThan(100)
      expect(drift(blow.exp, rates.exp)).toBeLessThan(limit)
      expect(drift(blow.kills, rates.kills)).toBeLessThan(limit)
      expect(Math.abs(blow.trips - rates.trips)).toBeLessThanOrEqual(1)
      if (map === 'pay_dun00') {
        // Review fix 1: the party wipes by rates about as often as blow by blow (each side computed live).
        expect(rates.wipes).toBeGreaterThanOrEqual(blow.wipes / 2)
        expect(rates.wipes).toBeLessThanOrEqual(blow.wipes * 2 + 0.25)
      }
    }, 120_000)
  }
})

type Long = { exp: number; kills: number; wipes: number; heldShare: number }

/**
 * Review fix 1 of stage 4 Task 6: 8 hours on pay_dun00, 20 seeds, where the party wipes and is sometimes held. The
 * same party unwatched (through `advance` with an empty watch list, so wipes go through the real wipe code and the
 * hold follows from their spacing) against blow by blow. Everything is computed from live runs, nothing pinned.
 */
async function longRun(level: number, seeds: number): Promise<{ blow: Long; rates: Long }> {
  const blow: Long = { exp: 0, kills: 0, wipes: 0, heldShare: 0 }
  const rates: Long = { exp: 0, kills: 0, wipes: 0, heldShare: 0 }
  for (let seed = FIRST_SEED; seed < FIRST_SEED + seeds; seed++) {
    const start = potionSwordman(data, 'pay_dun00', level, 30, seed)
    const before = totalBaseExp(start.characters.c1 as Character)
    const watched = advance(start, data, 8 * HOUR)
    const unwatched = advance(start, data, 8 * HOUR, [], { backgroundProgress: true })
    blow.exp += totalBaseExp(watched.state.characters.c1 as Character) - before
    rates.exp += totalBaseExp(unwatched.state.characters.c1 as Character) - before
    blow.kills += watched.events.filter((e) => e.kind === 'exp' && e.base > 0).length
    for (const e of unwatched.events) if (e.kind === 'backgroundProgress') for (const n of Object.values(e.kills)) rates.kills += n
    blow.wipes += count(watched.events, 'partyWiped')
    rates.wipes += count(unwatched.events, 'partyWiped')
    blow.heldShare += count(watched.events, 'partyHeld') > 0 ? 1 : 0
    rates.heldShare += count(unwatched.events, 'partyHeld') > 0 ? 1 : 0
    await yieldToWorker()
  }
  const mean = (m: Long): Long => ({ exp: m.exp / seeds, kills: m.kills / seeds, wipes: m.wipes / seeds, heldShare: m.heldShare / seeds })
  return { blow: mean(blow), rates: mean(rates) }
}

describe('wipes and holds (review fix 1): rates against blow by blow, 8 hours', () => {
  for (const [level, seeds] of [
    [30, LONG_SEEDS],
    [40, SEEDS]
  ] as const) {
    const inThisRun = seeds === LONG_SEEDS ? BENCH : !BENCH
    it.skipIf(!inThisRun)(`level ${level} Swordman with potions, sitting below 50% HP, on pay_dun00, ${seeds} seeds: wipes within ×2, held share within 0.35, exp and kills within 15%`, async () => {
      const { blow, rates } = await longRun(level, seeds)
      console.log(
        `8h pay_dun00 L${level}: blow wipes ${blow.wipes.toFixed(2)} held ${blow.heldShare.toFixed(2)} exp ${blow.exp.toFixed(0)} kills ${blow.kills.toFixed(0)}` +
          ` | rates wipes ${rates.wipes.toFixed(2)} held ${rates.heldShare.toFixed(2)} exp ${rates.exp.toFixed(0)} kills ${rates.kills.toFixed(0)}`
      )
      expect(blow.wipes).toBeGreaterThan(1)
      expect(rates.wipes).toBeGreaterThanOrEqual(blow.wipes / 2)
      expect(rates.wipes).toBeLessThanOrEqual(blow.wipes * 2)
      expect(Math.abs(rates.heldShare - blow.heldShare)).toBeLessThanOrEqual(0.35)
      expect(drift(blow.exp, rates.exp)).toBeLessThan(0.15)
      expect(drift(blow.kills, rates.kills)).toBeLessThan(0.15)
    }, 1_200_000)
  }
})
