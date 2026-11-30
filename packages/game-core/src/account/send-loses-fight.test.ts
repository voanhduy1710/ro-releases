import { describe, expect, it } from 'vitest'
import { backgroundProblem } from '../background/shape.ts'
import { isRateFighting, withoutRates } from '../background/rates.ts'
import { potionSwordman } from '../background/test-kit.ts'
import { bossOrderOf } from '../bosses/hunt.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import type { Command } from '../engine/command-types.ts'
import { addCharacter, characterIn, play } from '../engine/test-kit.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import { deathPenalty } from '../rewards/exp.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import type { Character, GameState, Party } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { inFightByRates } from './party-admin.ts'

/**
 * Owner decision O2 (2026-11-30): sending a party to another map or home (`setPartyMap`) and starting or calling off a
 * boss hunt that moves it (`huntBoss`, `cancelBossHunt`) in a fight lose that fight, as a member leaving does
 * (account/party-admin.ts `loseFightOnChange`). Owner decision O3 (2026-11-30): a command that throws the rates away
 * first does not make the leave after it free.
 */

const data = loadTestData()
const PHREEONI_KEY = 'moc_fild17:1159'
const make = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })
const p1 = (state: GameState): Party => state.parties.p1 as Party

function change(state: GameState, id: string, changes: Partial<Character>): GameState {
  return { ...state, characters: { ...state.characters, [id]: { ...characterIn(state, id), ...changes } } }
}

function withParty(state: GameState, changes: Partial<Party>): GameState {
  return { ...state, parties: { ...state.parties, p1: { ...p1(state), ...changes } } }
}

/** A level 30 Swordman c1 and a second one c2 in p1, watched on prt_fild08 until a fight is on. */
function watchedFight(): GameState {
  let state = potionSwordman(data, 'prt_fild08', 30)
  const made = addCharacter(state, data, { job: 'Swordman', baseLevel: 30, jobLevel: 20, stats: { str: 30, agi: 20, dex: 15 }, gear: ['Blade_'] })
  state = play(made.state, data, { kind: 'assignToParty', characterId: made.id, partyId: 'p1' })
  for (const id of Object.keys(state.characters)) state = change(state, id, { baseExp: 20_000, jobExp: 8_000 })
  for (let n = 0; n < 400 && p1(state).encounter === null; n++) state = advance(state, data, 500, ['p1']).state
  if (p1(state).encounter === null) throw new Error('no fight began')
  return state
}

/** The same party between two fights: looking for its next monster. */
function betweenFights(): GameState {
  const live = watchedFight()
  return withParty(live, { encounter: null, activity: { kind: 'fighting', nextEncounterAtMs: live.clockMs + 4_000 } })
}

function expectPaidOnce(after: GameState, before: GameState, id: string): void {
  const paid = deathPenalty(characterIn(before, id), data)
  expect(paid.baseExp).toBeLessThan(characterIn(before, id).baseExp)
  expect(characterIn(after, id)).toMatchObject({ hp: 0, baseExp: paid.baseExp, jobExp: paid.jobExp })
}

/** p1 lost its fight as a wipe: in its town, being served, the streak one higher (and kept). */
function expectLost(after: GameState, before: GameState): void {
  const was = p1(before)
  expect(p1(after)).toMatchObject({
    encounter: null,
    location: was.town,
    wipeStreak: was.wipeStreak + 1,
    wipeFreeFightMs: 0,
    activity: { kind: 'restocking', doneAtMs: before.clockMs + tuning.townServiceMs }
  })
  for (const id of p1(before).members) expectPaidOnce(after, before, id)
}

function expectUnharmed(after: GameState, before: GameState): void {
  for (const id of p1(before).members) expect(characterIn(after, id)).toMatchObject({ hp: characterIn(before, id).hp, baseExp: characterIn(before, id).baseExp })
}

describe('O2: setPartyMap in a watched fight', () => {
  it('to another map: the fight is lost; the party is served in its town and then walks to the new map', () => {
    const before = watchedFight()
    const after = play(deepFreeze(before), data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild05' })
    expectLost(after, before)
    expect(p1(after).targetMap).toBe('prt_fild05')
    let later = after
    for (let n = 0; n < 60 && p1(later).activity.kind !== 'travelling'; n++) later = advance(later, data, 1_000, ['p1']).state
    expect(p1(later).activity).toMatchObject({ kind: 'travelling', to: 'map' })
    const trip = p1(later).activity
    if (trip.kind === 'travelling') expect(trip.route.at(-1)).toBe('prt_fild05')
    expect(characterIn(later, 'c1').hp).toBeGreaterThan(0)
  })

  it('home (map null): the fight is lost; the party stays in its town with no map', () => {
    const before = watchedFight()
    const after = play(deepFreeze(before), data, { kind: 'setPartyMap', partyId: 'p1', map: null })
    expectLost(after, before)
    expect(p1(after).targetMap).toBeNull()
  })

  it('the third loss in a row holds the party in town once it is served', () => {
    const live = watchedFight()
    const before = withParty(live, { wipeStreak: tuning.wipesBeforeHold - 1 })
    const after = play(before, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild05' })
    expect(p1(after).wipeStreak).toBe(tuning.wipesBeforeHold)
    const served = advance(after, data, tuning.townServiceMs + 1_000, ['p1']).state
    expect(p1(served).activity).toEqual({ kind: 'held', reason: 'wipes' })
  })

  it('to the map it already farms: nothing changes, the fight goes on', () => {
    const before = watchedFight()
    expect(play(before, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })).toBe(before)
  })

  it('between fights: no loss; the party walks off unharmed and its streak is reset', () => {
    const before = withParty(betweenFights(), { wipeStreak: 1 })
    const after = play(deepFreeze(before), data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild05' })
    expectUnharmed(after, before)
    expect(p1(after)).toMatchObject({ wipeStreak: 0, targetMap: 'prt_fild05', activity: { kind: 'travelling', to: 'map' } })
  })

  it('is deterministic and survives save and load', () => {
    const before = watchedFight()
    const a = play(before, data, { kind: 'setPartyMap', partyId: 'p1', map: null })
    const b = play(before, data, { kind: 'setPartyMap', partyId: 'p1', map: null })
    expect(a).toEqual(b)
    const parsed = parseSave(serializeSave(a))
    if ('error' in parsed) throw new Error(parsed.error)
    expect(parsed.state).toEqual(a)
  })
})

describe('O2: huntBoss and cancelBossHunt in a watched fight', () => {
  it('huntBoss in a fight: lost; the hunt is set and the grown streak kept; served, then off to the boss map', () => {
    const before = watchedFight()
    const after = play(deepFreeze(before), data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false })
    expectLost(after, before)
    expect(p1(after).targetMap).toBe('moc_fild17')
    expect(bossOrderOf(p1(after))).toEqual({ key: PHREEONI_KEY, thenMap: 'prt_fild08', auto: false })
  })

  it('huntBoss between fights: no loss; the streak is reset as before', () => {
    const before = withParty(betweenFights(), { wipeStreak: 1 })
    const after = play(deepFreeze(before), data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false })
    expectUnharmed(after, before)
    expect(p1(after)).toMatchObject({ wipeStreak: 0, targetMap: 'moc_fild17', activity: { kind: 'travelling' } })
  })

  it('cancelBossHunt in a fight that it moves away from: lost; the hunt is gone and the party heads back to thenMap', () => {
    const before = withParty(watchedFight(), { bossOrder: { key: PHREEONI_KEY, thenMap: 'prt_fild05', auto: false } })
    const after = play(deepFreeze(before), data, { kind: 'cancelBossHunt', partyId: 'p1' })
    expectLost(after, before)
    expect(p1(after)).toMatchObject({ targetMap: 'prt_fild05', bossOrder: null })
  })

  it('cancelBossHunt between fights: no loss', () => {
    const before = withParty(betweenFights(), { bossOrder: { key: PHREEONI_KEY, thenMap: 'prt_fild05', auto: false } })
    const after = play(deepFreeze(before), data, { kind: 'cancelBossHunt', partyId: 'p1' })
    expectUnharmed(after, before)
    expect(p1(after)).toMatchObject({ targetMap: 'prt_fild05', bossOrder: null, activity: { kind: 'travelling' } })
  })

  it('cancelBossHunt when it already farms thenMap: it only forgets the hunt; the fight goes on', () => {
    const before = withParty(watchedFight(), { bossOrder: { key: PHREEONI_KEY, thenMap: 'prt_fild08', auto: false } })
    const after = play(before, data, { kind: 'cancelBossHunt', partyId: 'p1' })
    expectUnharmed(after, before)
    expect(p1(after).encounter).toEqual(p1(before).encounter)
    expect(p1(after).bossOrder).toBeNull()
  })
})

describe('O2 + O3: a party fighting by rates (out of sight, offline)', () => {
  /** The level 40 Swordman c1 on pay_dun00 after 30 minutes nobody watched, plus a spare c2. */
  function rated(): GameState {
    const start = play(potionSwordman(data, 'pay_dun00', 40, 30, 7), data, make('Spare'))
    const state = advance(start, data, 30 * 60_000, []).state
    expect(isRateFighting(p1(state))).toBe(true)
    expect(p1(state).background!.rates).not.toBeNull()
    return change(state, 'c1', { baseExp: Math.max(characterIn(state, 'c1').baseExp, 20_000), jobExp: Math.max(characterIn(state, 'c1').jobExp, 8_000) })
  }

  function at(state: GameState, inFight: boolean): GameState {
    let s = state
    for (let n = 0; n < 200; n++) {
      if (isRateFighting(p1(s)) && inFightByRates(p1(s), s.clockMs) === inFight) return s
      s = advance(s, data, 1_000, []).state
    }
    throw new Error(`no moment with inFight ${String(inFight)}`)
  }

  it('setPartyMap inside a fight by rates: lost (deaths, streak + 1, in town)', () => {
    const before = at(rated(), true)
    const after = play(deepFreeze(before), data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    expectLost(after, before)
    expect(p1(after)).toMatchObject({ targetMap: 'prt_fild08', background: { rates: null, chunk: null, bagScale: null } })
  })

  it('a map change drops the old map rates and their lastFight', () => {
    const before = at(rated(), false)
    const sent = play(before, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    expect(p1(sent).background).toMatchObject({ rates: null })
    expect(p1(sent).background!.lastFight).toBeUndefined()
  })

  it('a loss by a send with a streak already running: the streak grows by one and is kept', () => {
    const live = watchedFight()
    const before = withParty(live, { wipeStreak: 1, wipeFreeFightMs: 5_000 })
    const after = play(before, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false })
    expect(p1(after)).toMatchObject({ wipeStreak: 2, wipeFreeFightMs: 0 })
    const home = play(withParty(live, { wipeStreak: 1 }), data, { kind: 'setPartyMap', partyId: 'p1', map: null })
    expect(p1(home).wipeStreak).toBe(2)
  })

  it('setPartyMap home between fights by rates: no loss', () => {
    const before = at(rated(), false)
    const after = play(deepFreeze(before), data, { kind: 'setPartyMap', partyId: 'p1', map: null })
    expectUnharmed(after, before)
    expect(p1(after)).toMatchObject({ targetMap: null, wipeStreak: 0, activity: { kind: 'travelling', to: 'town' } })
  })

  it('huntBoss inside a fight by rates: lost; between fights: not', () => {
    const inside = at(rated(), true)
    expectLost(play(inside, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false }), inside)
    const outside = at(rated(), false)
    expectUnharmed(play(outside, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false }), outside)
  })

  it('O3: the rates thrown away keep their share of time in fights, and a save keeps it', () => {
    const before = rated()
    const share = p1(before).background!.rates!.fightShare
    const thrown = withoutRates(p1(before)).background!
    expect(thrown).toMatchObject({ rates: null, lastFight: { share, members: ['c1'] } })
    const renamed = play(before, data, { kind: 'renameParty', partyId: 'p1', name: 'Other' })
    expect(p1(renamed).background).toMatchObject({ rates: null, lastFight: { share, members: ['c1'] } })
    const parsed = parseSave(serializeSave(renamed))
    if ('error' in parsed) throw new Error(parsed.error)
    expect(p1(parsed.state).background!.lastFight).toEqual({ share, members: ['c1'] })
    // The draw at a moment does not change with the rates thrown away: the same share, the same seed.
    for (let k = 0; k < 50; k++) expect(inFightByRates(p1(renamed), before.clockMs + k * 1_000)).toBe(inFightByRates(p1(before), before.clockMs + k * 1_000))
  })

  it('O3: a rename (rates thrown away) then a leave inside a fight still loses it', () => {
    const before = at(rated(), true)
    const renamed = play(before, data, { kind: 'renameParty', partyId: 'p1', name: 'Other' })
    expect(p1(renamed).background!.rates).toBeNull()
    const after = play(renamed, data, { kind: 'assignToParty', characterId: 'c1', partyId: null })
    expectPaidOnce(after, before, 'c1')
    expect(p1(after)).toMatchObject({ location: p1(before).town, wipeStreak: p1(before).wipeStreak + 1 })
  })

  it('O3: a join then the same character leaving inside a fight loses it for the members who fought', () => {
    const before = at(rated(), true)
    const joined = play(before, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    expect(characterIn(joined, 'c1')).toBe(characterIn(before, 'c1'))
    expect(p1(joined).background).toMatchObject({ rates: null, lastFight: { members: ['c1'] } })
    const after = play(joined, data, { kind: 'assignToParty', characterId: 'c2', partyId: null })
    expectPaidOnce(after, before, 'c1')
    // The newcomer was not in that fight: it pays nothing.
    expect(characterIn(after, 'c2')).toMatchObject({ hp: characterIn(before, 'c2').hp, baseExp: characterIn(before, 'c2').baseExp })
  })

  it('O3: a join then a map change inside a fight: the old member dies, the newcomer goes to town unharmed', () => {
    const before = at(rated(), true)
    const after = play(before, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' }, { kind: 'setPartyMap', partyId: 'p1', map: null })
    expectPaidOnce(after, before, 'c1')
    expect(characterIn(after, 'c2')).toMatchObject({ hp: characterIn(before, 'c2').hp, baseExp: characterIn(before, 'c2').baseExp })
    expect(p1(after)).toMatchObject({ members: ['c1', 'c2'], location: p1(before).town, wipeStreak: p1(before).wipeStreak + 1 })
  })

  it('O3: a rename then a map change inside a fight loses it; between fights it does not', () => {
    const inside = at(rated(), true)
    const a = play(inside, data, { kind: 'renameParty', partyId: 'p1', name: 'Other' }, { kind: 'setPartyMap', partyId: 'p1', map: null })
    expectLost(a, inside)
    const outside = at(rated(), false)
    const b = play(outside, data, { kind: 'renameParty', partyId: 'p1', name: 'Other' }, { kind: 'setPartyMap', partyId: 'p1', map: null })
    expectUnharmed(b, outside)
  })

  it('a party never measured is not in a fight', () => {
    const state = rated()
    const bg = p1(state).background!
    const { lastFight: _gone, ...never } = { ...bg, rates: null }
    expect(inFightByRates({ ...p1(state), background: never }, state.clockMs)).toBe(false)
  })

  it('the save check refuses a bad lastFight', () => {
    const bg = withoutRates(p1(rated())).background!
    expect(backgroundProblem(bg, 'bg')).toBeNull()
    expect(backgroundProblem({ ...bg, lastFight: { share: 1.5, members: [] } }, 'bg')).toMatch(/lastFight/)
    expect(backgroundProblem({ ...bg, lastFight: { share: Number.NaN, members: [] } }, 'bg')).toMatch(/lastFight/)
    expect(backgroundProblem({ ...bg, lastFight: { share: 0.5, members: [1] } }, 'bg')).toMatch(/lastFight/)
    expect(backgroundProblem({ ...bg, lastFight: { share: 0.5 } }, 'bg')).toMatch(/lastFight/)
  })
})

describe('applyCommand refuses still come before any loss', () => {
  it('a refused map change (a town) in a fight changes nothing', () => {
    const before = watchedFight()
    const result = applyCommand(before, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prontera' })
    expect(result.error?.kind).toBe('isTown')
    expect(result.state).toBe(before)
  })
})
