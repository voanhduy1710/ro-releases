import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { yieldToWorker } from '../engine/test-kit.ts'
import type { GameEvent } from '../fight/events.ts'
import type { GameState, PartyBackground } from '../state/types.ts'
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
    await yieldToWorker()
  }
  return { watched, away }
}

/**
 * Item 307 (owner 2026-12-24): time away earns the same as watching. The sample behind the away earnings starts at
 * full HP and SP; it used to stop at 60 kills, so a party that uses its SP up was paid its first minutes all night.
 */
describe('a party that uses much SP earns the same away as watched, 2 hours (item 307)', () => {
  it('without a sit rule: it runs dry, drinks its potions and walks to town away as well', async () => {
    // 16 games: the exp of one game of 2 hours away varies by about 10%, so four of them could miss 8% by luck alone.
    const { watched, away } = await compare((seed) => spBurners(data, { sit: false }, seed), 16)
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
      await yieldToWorker()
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

/**
 * The state as a version before item 307 saved it: the open chunk's rates come from a sample of 60 kills. That
 * version writes the evidence with its own four fields only, so the mark of whole cycles is never in it.
 */
function fromOldVersion(state: GameState, change: Partial<PartyBackground> = {}): GameState {
  const party = state.parties.p1!
  const { wholeCycles: _new, ...wipeEvidence } = party.background!.wipeEvidence
  const rates = { ...party.background!.rates!, tripsPerHour: 0, usedPerHour: {} }
  const old = { ...state, parties: { ...state.parties, p1: { ...party, background: { ...party.background!, rates, wipeEvidence, ...change } } } }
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
    expect(before.parties.p1?.background?.wipeEvidence.wholeCycles).toBeUndefined()
  })

  it('they are measured again at the next chunk, once, and nothing the party had is lost', () => {
    const chunk = old.parties.p1!.background!.chunk!
    const after = advance(old, data, chunk.endMs - old.clockMs, []).state
    const bg = after.parties.p1!.background!
    expect(bg.wipeEvidence.wholeCycles).toBe(true)
    expect(bg.rates?.tripsPerHour).toBeGreaterThan(0)
    expect(bg.measures).toBe(old.parties.p1!.background!.measures + 1)
    for (const id of old.parties.p1!.members) {
      expect(totalExp(after.characters[id]!, 'base', data)).toBeGreaterThanOrEqual(totalExp(old.characters[id]!, 'base', data))
      expect(after.characters[id]!.carried).toEqual(old.characters[id]!.carried)
    }
    expect(after.account.zeny).toBe(old.account.zeny)
    for (const [item, amount] of Object.entries(old.account.storage.stacks)) expect(after.account.storage.stacks[Number(item)] ?? 0).toBeGreaterThanOrEqual(amount)
  })

  // Review of item 307, finding 1: 7 days of old samples that saw no wipe, saved while the party was on screen (its
  // rates are dropped then and the evidence is kept), hid the wipes of the new samples: 3.2 times the watched exp.
  const manySafeHours = { sampledFightMs: 4_395_260, wipes: 0, runOuts: 0, runOutWipes: 0 }

  it('evidence saved with no rates (the party was watched) does not count either', () => {
    const watched = fromOldVersion(away, { rates: null, chunk: null, wipeEvidence: manySafeHours })
    const after = advance(watched, data, 1000, []).state.parties.p1!.background!
    expect(after.rates).not.toBeNull()
    expect(after.wipeEvidence).toEqual({ sampledFightMs: after.rates!.fightMs, wipes: after.rates!.wipes, runOuts: after.rates!.runOuts, runOutWipes: after.rates!.runOutWipes, wholeCycles: true })
  })

  it('nor does evidence an old version added while it shared the save: it writes its own four fields', () => {
    const shared = fromOldVersion(away, { wipeEvidence: manySafeHours })
    const chunk = shared.parties.p1!.background!.chunk!
    const after = advance(shared, data, chunk.endMs - shared.clockMs, []).state.parties.p1!.background!
    expect(after.wipeEvidence.sampledFightMs).toBe(after.rates!.fightMs)
  })

  it('evidence of this version is kept while the party is watched, and through a save', () => {
    const watched = advance(away, data, 60_000, ['p1']).state
    const before = watched.parties.p1!.background!
    expect(before.rates).toBeNull()
    expect(before.wipeEvidence).toEqual(away.parties.p1!.background!.wipeEvidence)
    const read = parseSave(serializeSave(watched))
    if ('error' in read) throw new Error(read.detail)
    // Long enough for the fight the player left to end.
    const after = advance(read.state, data, 300_000, []).state.parties.p1!.background!
    expect(after.measures).toBe(before.measures + 1)
    expect(after.wipeEvidence.sampledFightMs).toBe(before.wipeEvidence.sampledFightMs + after.rates!.fightMs)
  })
})
