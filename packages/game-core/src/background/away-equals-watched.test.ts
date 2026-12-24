import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import type { GameEvent } from '../fight/events.ts'
import type { GameState } from '../state/types.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { measureRates, totalExp } from './measure.ts'
import { plannedNovice, spBurners } from './test-kit.ts'

const data = loadTestData()
const HOUR = 3_600_000

type Result = { exp: number; trips: number }

/** Base exp of the whole party and its potion trips over 2 hours, watched or away. */
function play2h(start: GameState, watched: boolean): Result {
  const members = start.parties.p1?.members ?? []
  const sum = (state: GameState): number => members.reduce((total, id) => total + totalExp(state.characters[id]!, 'base', data), 0)
  const { state, events } = advance(start, data, 2 * HOUR, watched ? ['p1'] : [])
  // Every service in town is one `restocked` event; a loss brings the party there too.
  const count = (kind: GameEvent['kind']): number => events.filter((e) => e.kind === kind).length
  return { exp: sum(state) - sum(start), trips: count('restocked') - count('partyWiped') }
}

async function compare(make: (seed: number) => GameState, seeds: number): Promise<{ watched: Result; away: Result }> {
  const watched: Result = { exp: 0, trips: 0 }
  const away: Result = { exp: 0, trips: 0 }
  for (let seed = 1; seed <= seeds; seed++) {
    for (const [sum, isWatched] of [[watched, true], [away, false]] as const) {
      const got = play2h(make(seed), isWatched)
      sum.exp += got.exp / seeds
      sum.trips += got.trips / seeds
    }
    // Lets the test worker's event loop run between seeds (see drift.test.ts).
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
  return { watched, away }
}

/**
 * Item 307 (owner 2026-12-24): time away earns the same as watching. The sample behind the away earnings starts at
 * full HP and SP; it used to stop at 60 kills, so a party that uses its SP up was paid its first minutes all night.
 */
describe('a party that uses much SP earns the same away as watched, 2 hours (item 307)', () => {
  it('without a sit rule: it runs dry, drinks its potions and walks to town away as well', async () => {
    const { watched, away } = await compare((seed) => spBurners(data, { sit: false }, seed), 4)
    expect(watched.trips).toBeGreaterThan(4)
    expect(Math.abs(away.trips - watched.trips)).toBeLessThanOrEqual(1)
    expect(Math.abs(away.exp / watched.exp - 1)).toBeLessThan(0.08)
  })

  it('with sit rules: its rests have their normal share of the sample', async () => {
    // 24 samples against 3 watched runs: one sample's exp varies by about 6%, too much for a few runs to tell 12%.
    const SAMPLES = 24
    let perHour = 0
    for (let seed = 1; seed <= SAMPLES; seed++) {
      const rates = measureRates(spBurners(data, { sit: true }, seed), data, 'p1')
      expect(rates.tripsPerHour).toBe(0)
      for (const exp of Object.values(rates.expPerHour)) perHour += exp.base / SAMPLES
    }
    const { watched, away } = await compare((seed) => spBurners(data, { sit: true }, seed), 3)
    expect(watched.trips).toBe(0)
    expect(away.trips).toBe(0)
    expect(Math.abs((2 * perHour) / watched.exp - 1)).toBeLessThan(0.05)
  })

  it('a level 1 Novice with the starting rules earns the same as before the change and as watched', async () => {
    const { watched, away } = await compare((seed) => plannedNovice(data, 'prt_fild08', seed), 8)
    expect(Math.abs(away.exp / watched.exp - 1)).toBeLessThan(0.08)
  })
})

/** The state as a version before item 307 saved it: the open chunk's rates come from a sample of 60 kills. */
function fromOldVersion(state: GameState): GameState {
  const party = state.parties.p1!
  const { wholeCycles: _new, ...rates } = party.background!.rates!
  const old = { ...state, parties: { ...state.parties, p1: { ...party, background: { ...party.background!, rates: { ...rates, tripsPerHour: 0, usedPerHour: {} } } } } }
  const read = parseSave(serializeSave(old))
  if ('error' in read) throw new Error(read.detail)
  return read.state
}

describe('rates saved by a version before whole cycles (item 307)', () => {
  // Three minutes away: rates, an open chunk that is paid in part, kills not rolled yet, fractions owed.
  const away = advance(spBurners(data, { sit: false }), data, 180_000, []).state
  const old = fromOldVersion(away)

  it('the save loads with everything in it, and what the open chunk owes is still paid at the old rates', () => {
    expect(old.parties.p1?.background).toMatchObject({ chunk: away.parties.p1!.background!.chunk, unrolledKills: away.parties.p1!.background!.unrolledKills, carry: away.parties.p1!.background!.carry })
    const chunk = old.parties.p1!.background!.chunk!
    const left = chunk.endMs - old.clockMs
    expect(left).toBeGreaterThan(1)
    const before = advance(old, data, left - 1, []).state
    const rate = old.parties.p1!.background!.rates!.expPerHour.c1!.base
    const gained = totalExp(before.characters.c1!, 'base', data) - totalExp(old.characters.c1!, 'base', data)
    expect(Math.abs(gained - (rate * (left - 1)) / HOUR)).toBeLessThanOrEqual(1)
    expect(before.parties.p1?.background?.rates?.wholeCycles).toBeUndefined()
  })

  it('they are measured again at the next chunk, once, and nothing the party had is lost', () => {
    const chunk = old.parties.p1!.background!.chunk!
    const after = advance(old, data, chunk.endMs - old.clockMs, []).state
    const bg = after.parties.p1!.background!
    expect(bg.rates?.wholeCycles).toBe(true)
    expect(bg.rates?.tripsPerHour).toBeGreaterThan(0)
    expect(bg.measures).toBe(old.parties.p1!.background!.measures + 1)
    for (const id of old.parties.p1!.members) {
      expect(totalExp(after.characters[id]!, 'base', data)).toBeGreaterThanOrEqual(totalExp(old.characters[id]!, 'base', data))
      expect(after.characters[id]!.carried).toEqual(old.characters[id]!.carried)
    }
    expect(after.account.zeny).toBe(old.account.zeny)
    for (const [item, amount] of Object.entries(old.account.storage.stacks)) expect(after.account.storage.stacks[Number(item)] ?? 0).toBeGreaterThanOrEqual(amount)
  })
})
