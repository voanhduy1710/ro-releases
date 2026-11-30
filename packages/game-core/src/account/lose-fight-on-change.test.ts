import { describe, expect, it } from 'vitest'
import { catchUp } from '../background/catch-up.ts'
import { isRateFighting, noEvidence, withoutRates } from '../background/rates.ts'
import { potionSwordman } from '../background/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import type { Command } from '../engine/command-types.ts'
import { addCharacter, characterIn, play, skillId } from '../engine/test-kit.ts'
import { deepFreeze, itemId } from '../fight/test-kit.ts'
import { deathPenalty } from '../rewards/exp.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import type { Character, GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { inFightByRates } from './party-admin.ts'

/** Owner decision L3 (2026-11-25): a membership change in a fight loses that fight (account/party-admin.ts). */

const data = loadTestData()
const make = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })

function change(state: GameState, id: string, changes: Partial<Character>): GameState {
  return { ...state, characters: { ...state.characters, [id]: { ...characterIn(state, id), ...changes } } }
}

function expectConsistent(state: GameState): void {
  for (const c of Object.values(state.characters)) if (c.partyId !== null) expect(state.parties[c.partyId]?.members).toContain(c.id)
  for (const p of Object.values(state.parties)) for (const id of p.members) expect(state.characters[id]?.partyId).toBe(p.id)
}

/** A level 30 Swordman (c1, party p1, exp to lose) with `extra` Swordmen in p1, watched on prt_fild08 until a fight is on. */
function watchedFight(extra = 0): GameState {
  let state = potionSwordman(data, 'prt_fild08', 30)
  for (let n = 0; n < extra; n++) {
    const made = addCharacter(state, data, { job: 'Swordman', baseLevel: 30, jobLevel: 20, stats: { str: 30, agi: 20, dex: 15 }, gear: ['Blade_'] })
    state = play(made.state, data, { kind: 'assignToParty', characterId: made.id, partyId: 'p1' })
  }
  for (const id of Object.keys(state.characters)) state = change(state, id, { baseExp: 20_000, jobExp: 8_000 })
  for (let n = 0; n < 400 && state.parties.p1!.encounter === null; n++) state = advance(state, data, 500, ['p1']).state
  if (state.parties.p1!.encounter === null) throw new Error('no fight began')
  return state
}

/** Expects `id` dead with exactly one death penalty taken from `before`. */
function expectPaidOnce(after: GameState, before: GameState, id: string): void {
  const paid = deathPenalty(characterIn(before, id), data)
  expect(paid.baseExp).toBeLessThan(characterIn(before, id).baseExp)
  expect(characterIn(after, id)).toMatchObject({ hp: 0, baseExp: paid.baseExp, jobExp: paid.jobExp })
}

/** Expects party p1 to have lost its fight as a wipe does: in its town, being served, the streak one higher. */
function expectWiped(after: GameState, before: GameState): void {
  const was = before.parties.p1!
  expect(after.parties.p1).toMatchObject({
    encounter: null,
    location: was.town,
    wipeStreak: was.wipeStreak + 1,
    wipeFreeFightMs: 0,
    activity: { kind: 'restocking', doneAtMs: before.clockMs + tuning.townServiceMs }
  })
}

describe('L3: a membership change in a watched fight loses it', () => {
  it('a member leaving: both the one leaving and the one staying die and pay once; the party wipes to town', () => {
    const before = watchedFight(1)
    const after = play(deepFreeze(before), data, { kind: 'assignToParty', characterId: 'c2', partyId: null })
    expectPaidOnce(after, before, 'c1')
    expectPaidOnce(after, before, 'c2')
    expectWiped(after, before)
    expect(after.parties.p1!.members).toEqual(['c1'])
    expect(characterIn(after, 'c2').partyId).toBeNull()
    expectConsistent(after)
  })

  it('the last member leaving: it dies and pays once; the empty party is idle in its town', () => {
    const before = watchedFight()
    const after = play(deepFreeze(before), data, { kind: 'assignToParty', characterId: 'c1', partyId: null })
    expectPaidOnce(after, before, 'c1')
    expect(after.parties.p1).toMatchObject({ members: [], encounter: null, location: before.parties.p1!.town, activity: { kind: 'idle' }, wipeStreak: 1 })
    expectConsistent(after)
  })

  it('a character joining a party in a fight loses that fight; the newcomer was not in it and keeps its HP and exp', () => {
    let before = watchedFight()
    before = play(before, data, make('New'))
    const newcomer = before.parties.p2!.members[0]!
    before = change(before, newcomer, { baseExp: 30, hp: 20 })
    const after = play(deepFreeze(before), data, { kind: 'assignToParty', characterId: newcomer, partyId: 'p1' })
    expectPaidOnce(after, before, 'c1')
    expectWiped(after, before)
    expect(after.parties.p1!.members).toEqual(['c1', newcomer])
    expect(characterIn(after, newcomer)).toMatchObject({ hp: 20, baseExp: 30, partyId: 'p1' })
    expect(after.parties.p2).toMatchObject({ members: [], activity: { kind: 'idle' } })
    expectConsistent(after)
  })

  it('disbanding a party in a fight loses it before the members are freed', () => {
    const before = watchedFight(1)
    const after = play(deepFreeze(before), data, { kind: 'disbandParty', partyId: 'p1' })
    expect(after.parties.p1).toBeUndefined()
    expectPaidOnce(after, before, 'c1')
    expectPaidOnce(after, before, 'c2')
    expect(characterIn(after, 'c1').partyId).toBeNull()
    expectConsistent(after)
  })

  it('deleting a member of a party in a fight loses it for the members who stay', () => {
    const before = watchedFight(1)
    const after = play(deepFreeze(before), data, { kind: 'deleteCharacter', characterId: 'c2' })
    expect(after.characters.c2).toBeUndefined()
    expectPaidOnce(after, before, 'c1')
    expectWiped(after, before)
    expect(after.parties.p1!.members).toEqual(['c1'])
    expectConsistent(after)
  })

  it('a member starting a job change in a fight loses it (it leaves the party); the others die too', () => {
    let before = watchedFight(1)
    // c2 a Swordman ready for Knight: job level 40, every skill point spent, the items in storage.
    const skills: Character['skills'] = { ...characterIn(before, 'c2').skills }
    for (const [name, level] of Object.entries({ NV_BASIC: 9, SM_BASH: 10, SM_PROVOKE: 10, SM_MAGNUM: 10, SM_ENDURE: 10, SM_RECOVERY: 9 })) skills[skillId(data, name)] = level
    before = change(before, 'c2', { baseLevel: 50, jobLevel: 40, skillPoints: 0, skills })
    const items = ["Elder_Pixie's_Beard", 'Wing_Of_Red_Bat', 'Orcish_Voucher', 'Moth_Dust', 'Reptile_Tongue', "Wild_Boar's_Mane"]
    before = play(before, data, ...items.map((name): Command => ({ kind: 'debugGiveItem', itemId: itemId(data, name), amount: 5 })))
    const result = applyCommand(deepFreeze(before), data, { kind: 'startJobChange', characterId: 'c2', toJob: 'Knight' })
    expect(result.error).toBeNull()
    const after = result.state
    expectPaidOnce(after, before, 'c1')
    expectPaidOnce(after, before, 'c2')
    expectWiped(after, before)
    expect(characterIn(after, 'c2')).toMatchObject({ partyId: null, jobChange: { toJob: 'Knight' } })
    expectConsistent(after)
  })

  it('the wipe streak the loss grows is kept, not reset by the same membership change', () => {
    let before = watchedFight(1)
    before = { ...before, parties: { ...before.parties, p1: { ...before.parties.p1!, wipeStreak: 1, wipeFreeFightMs: 5_000 } } }
    const after = play(before, data, { kind: 'assignToParty', characterId: 'c2', partyId: null })
    expect(after.parties.p1).toMatchObject({ wipeStreak: 2, wipeFreeFightMs: 0 })
  })

  it('a loss that makes the third wipe in a row holds the party in town once it is served', () => {
    let before = watchedFight(1)
    before = { ...before, parties: { ...before.parties, p1: { ...before.parties.p1!, wipeStreak: tuning.wipesBeforeHold - 1 } } }
    const after = play(before, data, { kind: 'assignToParty', characterId: 'c2', partyId: null })
    expect(after.parties.p1!.wipeStreak).toBe(tuning.wipesBeforeHold)
    const served = advance(after, data, tuning.townServiceMs + 1_000, ['p1']).state
    expect(served.parties.p1!.activity).toEqual({ kind: 'held', reason: 'wipes' })
  })

  it('a member already dead in the fight is not charged again', () => {
    const live = watchedFight(1)
    const enc = live.parties.p1!.encounter!
    let before: GameState = { ...live, parties: { ...live.parties, p1: { ...live.parties.p1!, encounter: { ...enc, players: enc.players.map((f) => (f.id === 'c2' ? { ...f, hp: 0 } : f)) } } } }
    before = change(before, 'c2', { hp: 0 })
    const after = play(before, data, { kind: 'assignToParty', characterId: 'c2', partyId: null })
    expect(characterIn(after, 'c2')).toMatchObject({ hp: 0, baseExp: 20_000, jobExp: 8_000 })
    expectPaidOnce(after, before, 'c1')
  })

  it('looking for the next monster is not a fight: a change then costs nothing', () => {
    const live = watchedFight(1)
    const before: GameState = { ...live, parties: { ...live.parties, p1: { ...live.parties.p1!, encounter: null, activity: { kind: 'fighting', nextEncounterAtMs: live.clockMs + 4_000 } } } }
    const after = play(before, data, { kind: 'assignToParty', characterId: 'c2', partyId: null })
    expect(characterIn(after, 'c1')).toMatchObject({ hp: characterIn(before, 'c1').hp, baseExp: 20_000 })
    expect(characterIn(after, 'c2')).toMatchObject({ hp: characterIn(before, 'c2').hp, baseExp: 20_000 })
    expect(after.parties.p1).toMatchObject({ activity: { kind: 'fighting', nextEncounterAtMs: live.clockMs + 4_000 }, wipeStreak: 0 })
  })

  it('is deterministic and survives save and load; the party is served and fights again afterwards', () => {
    const before = watchedFight(1)
    const command: Command = { kind: 'assignToParty', characterId: 'c2', partyId: null }
    const after = play(before, data, command)
    expect(play(before, data, command)).toEqual(after)
    const parsed = parseSave(serializeSave(after))
    if ('error' in parsed) throw new Error(parsed.error)
    expect(parsed.state.version).toBe(4)
    expect(parsed.state).toEqual(after)
    const later = advance(parsed.state, data, 10 * 60_000, ['p1']).state
    expect(characterIn(later, 'c1').hp).toBeGreaterThan(0)
    expect(characterIn(later, 'c2').hp).toBe(0)
    expect(later.parties.p1!.activity.kind).not.toBe('restocking')
  })
})

describe('L3: a membership change of a party fighting by rates (background)', () => {
  /** The level 40 Swordman on pay_dun00 after 30 minutes nobody watched (fighting by rates), plus a spare c2. */
  function rated(): GameState {
    const start = play(potionSwordman(data, 'pay_dun00', 40, 30, 7), data, make('Spare'))
    const state = advance(start, data, 30 * 60_000, []).state
    expect(isRateFighting(state.parties.p1!)).toBe(true)
    expect(state.parties.p1!.background!.rates).not.toBeNull()
    return change(state, 'c1', { baseExp: Math.max(characterIn(state, 'c1').baseExp, 20_000), jobExp: Math.max(characterIn(state, 'c1').jobExp, 8_000) })
  }

  /** The state moved on second by second (nobody watched) until the rates put p1 inside a fight (or not). */
  function at(state: GameState, inFight: boolean): GameState {
    let s = state
    for (let n = 0; n < 200; n++) {
      if (isRateFighting(s.parties.p1!) && inFightByRates(s.parties.p1!, s.clockMs) === inFight) return s
      s = advance(s, data, 1_000, []).state
    }
    throw new Error(`no moment with inFight ${String(inFight)}`)
  }

  it('the draw puts the party inside a fight for about its measured share of the time', () => {
    const state = rated()
    const party = state.parties.p1!
    const share = party.background!.rates!.fightShare
    expect(share).toBeGreaterThan(0)
    let inside = 0
    const n = 2_000
    for (let k = 0; k < n; k++) if (inFightByRates(party, state.clockMs + k * 1_000)) inside++
    expect(Math.abs(inside / n - share)).toBeLessThan(0.05)
  })

  it('inside a fight: a newcomer loses it; the member pays once, earned exp fractions stay, rates, evidence and bag scale go', () => {
    const before = at(rated(), true)
    const party = before.parties.p1!
    const settled = withoutRates(party).background!
    // Not vacuous: the bag had a scale, the chunk had paid fractions into the carry.
    expect(party.background!.bagScale).not.toBeNull()
    expect(party.background!.chunk).not.toBeNull()
    const after = play(deepFreeze(before), data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    expectPaidOnce(after, before, 'c1')
    expectWiped(after, before)
    expect(characterIn(after, 'c2').hp).toBe(characterIn(before, 'c2').hp)
    expect(after.parties.p1!.background).toMatchObject({ rates: null, chunk: null, bagScale: null, carry: settled.carry, wipeEvidence: noEvidence(), unrolledKills: settled.unrolledKills })
    expect(after.parties.p1!.background!.homunculusEvidence).toBeUndefined()
    expectConsistent(after)
  })

  it('disbanding inside a fight by rates loses it: the member is freed dead with one penalty', () => {
    const before = at(rated(), true)
    const after = play(deepFreeze(before), data, { kind: 'disbandParty', partyId: 'p1' })
    expect(after.parties.p1).toBeUndefined()
    expectPaidOnce(after, before, 'c1')
    expect(characterIn(after, 'c1').partyId).toBeNull()
  })

  it('between fights: the change costs nothing and the party fights on with its rates thrown away (as before L3)', () => {
    const before = at(rated(), false)
    expect(before.parties.p1!.background!.rates!.fightShare).toBeLessThan(1)
    const after = play(deepFreeze(before), data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    expect(characterIn(after, 'c1')).toMatchObject({ hp: characterIn(before, 'c1').hp, baseExp: characterIn(before, 'c1').baseExp })
    expect(isRateFighting(after.parties.p1!)).toBe(true)
    expect(after.parties.p1!).toMatchObject({ wipeStreak: before.parties.p1!.wipeStreak, background: { rates: null } })
  })

  it('a second change at the same moment, after the rates were thrown away, is not a fight either', () => {
    const before = at(rated(), false)
    const once = play(before, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    const twice = play(once, data, { kind: 'assignToParty', characterId: 'c2', partyId: null })
    expect(characterIn(twice, 'c1').baseExp).toBe(characterIn(before, 'c1').baseExp)
    expect(isRateFighting(twice.parties.p1!)).toBe(true)
  })

  it('offline catch-up after the loss: the party is served in town, goes back and earns again', () => {
    const before = at(rated(), true)
    const lost = play(before, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    const parsed = parseSave(serializeSave(lost))
    if ('error' in parsed) throw new Error(parsed.error)
    const { state } = catchUp(parsed.state, data, 2 * 3_600_000)
    const c1 = characterIn(state, 'c1')
    const paid = characterIn(lost, 'c1')
    expect(c1.baseLevel > paid.baseLevel || c1.baseExp > paid.baseExp).toBe(true)
    expect(Number.isFinite(c1.baseExp)).toBe(true)
    expectConsistent(state)
  })
})
