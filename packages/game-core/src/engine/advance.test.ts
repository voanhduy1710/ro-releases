import { describe, expect, it } from 'vitest'
import { toCombatant } from '../combat/combatant.ts'
import { loadTestData } from '../data/test-data.ts'
import { computeDerived } from '../derive/derived.ts'
import type { GameEvent } from '../fight/events.ts'
import { deepFreeze, itemId } from '../fight/test-kit.ts'
import { mixSeed } from '../rng.ts'
import type { GameState } from '../state/types.ts'
import { advance } from './advance.ts'
import { playerFighter } from './fighter.ts'
import { grantExp } from './grant-exp.ts'
import { pickEncounter } from './spawn.ts'
import { createRng } from '../rng.ts'
import { addCharacter, characterIn, debugGame, farmAt, KNIGHT, play } from './test-kit.ts'
import { potionSwordman } from '../background/test-kit.ts'

const data = loadTestData()
const HOUR = 3_600_000

/** A Knight farming `prt_fild08`, ready to advance. */
function farming(seed = 1, map = 'prt_fild08'): GameState {
  const { state } = addCharacter(debugGame(seed), data, KNIGHT)
  return farmAt(state, data, map)
}

const count = (events: GameEvent[], kind: GameEvent['kind']): number => events.filter((e) => e.kind === kind).length

describe('advance: one hour on prt_fild08', () => {
  const start = deepFreeze(farming())
  const { state, events } = advance(start, data, HOUR)

  it('moves the clock by exactly one hour and kills monsters', () => {
    expect(state.clockMs).toBe(start.clockMs + HOUR)
    const wins = events.filter((e) => e.kind === 'encounterEnd' && e.result === 'playersWon').length
    expect(wins).toBeGreaterThan(500)
    expect(count(events, 'encounterStart') - count(events, 'encounterEnd')).toBeLessThanOrEqual(1)
    expect(events.filter((e) => e.kind === 'encounterEnd' && e.result !== 'playersWon')).toEqual([])
  })

  it('gives exactly the exp its exp events say', () => {
    const before = characterIn(start, 'c1')
    const after = characterIn(state, 'c1')
    expect(count(events, 'levelUp')).toBe(0)
    const base = events.reduce((sum, e) => (e.kind === 'exp' ? sum + e.base : sum), 0)
    const job = events.reduce((sum, e) => (e.kind === 'exp' ? sum + e.job : sum), 0)
    expect(base).toBeGreaterThan(0)
    expect(after.baseExp - before.baseExp).toBe(base)
    expect(after.jobExp - before.jobExp).toBe(job)
  })

  it('puts every drop into the storage: equipment as pieces, the rest as stacks', () => {
    const stacked = new Map<number, number>()
    let pieces = 0
    for (const e of events) {
      if (e.kind !== 'drop') continue
      if (e.pieceId === null) stacked.set(e.itemId, (stacked.get(e.itemId) ?? 0) + e.amount)
      else {
        pieces++
        expect(state.account.storage.pieces[e.pieceId]).toEqual({ id: e.pieceId, itemId: e.itemId, refine: 0, cards: [] })
        expect(['Weapon', 'Armor']).toContain(data.item(e.itemId)?.type)
      }
    }
    expect(stacked.size).toBeGreaterThan(3)
    expect(state.account.storage.stacks).toEqual(Object.fromEntries(stacked))
    // The Knight's starter kit and Claymore are pieces i1 to i3; every other piece came from a drop.
    expect(Object.keys(state.account.storage.pieces)).toHaveLength(pieces + 3)
    expect(pieces).toBeGreaterThan(0)
    expect(state.nextIds.piece).toBe(pieces + 4)
  })

  it('reports events in time order, inside the hour, and each fight with its monsters', () => {
    const times = events.map((e) => e.atMs)
    expect(times).toEqual([...times].sort((a, b) => a - b))
    expect(times.at(-1)).toBeLessThanOrEqual(state.clockMs)
    const first = events[0]
    expect(first).toMatchObject({ kind: 'encounterStart', atMs: 3_820, partyId: 'p1', map: 'prt_fild08' })
    expect(first?.kind === 'encounterStart' && first.monsters).toEqual([{ id: 'm1', mobId: expect.any(Number) }])
  })

  it('searches for 3,820 ms between the end of one fight and the start of the next', () => {
    const marks = events.filter((e) => e.kind === 'encounterStart' || e.kind === 'encounterEnd')
    for (let i = 1; i + 1 < marks.length; i += 2) {
      expect(marks[i]?.kind).toBe('encounterEnd')
      expect((marks[i + 1] as GameEvent).atMs - (marks[i] as GameEvent).atMs).toBe(3_820)
    }
  })

  it('leaves the character after a won fight with the HP its fighter had left, not the maximum', () => {
    // Nothing heals between fights (design 6.3). Send the party home, so that no fight is open: the last blow a
    // monster landed on the Knight then tells the HP it has.
    const lastHurt = events.findLast((e) => e.kind === 'attack' && e.targetId === 'c1' && e.damage > 0)
    const lastEnd = events.findLast((e) => e.kind === 'encounterEnd')
    const idle = play(state, data, { kind: 'setPartyMap', partyId: 'p1', map: null })
    const knight = characterIn(idle, 'c1')
    const derived = computeDerived(knight, idle, data)
    expect(knight.hp).toBeLessThan(derived.maxHp)
    expect(knight.sp).toBe(derived.maxSp)
    if (lastHurt?.kind !== 'attack' || lastEnd === undefined) throw new Error('the Knight was never hurt')
    // A blow after the last finished fight belongs to the fight the command gave up; its damage is not kept.
    if (lastHurt.atMs <= lastEnd.atMs) expect(knight.hp).toBe(lastHurt.targetHp)
  })
})

describe('advance: the same result however time is sliced', () => {
  it('advance(s, 3,600,000) equals 3,600 calls of advance(s, 1,000)', () => {
    const start = deepFreeze(farming(11))
    const whole = advance(start, data, HOUR)

    let state = start
    const events: GameEvent[] = []
    for (let i = 0; i < 3_600; i++) {
      const step = advance(state, data, 1_000)
      state = step.state
      events.push(...step.events)
    }
    expect(state).toEqual(whole.state)
    expect(events).toEqual(whole.events)
  })

  it('holds with two parties rolling from the one random source, in uneven slices, with a fight left open', () => {
    let start = addCharacter(farming(5, 'pay_dun00'), data, { ...KNIGHT, name: 'Second' }).state
    start = deepFreeze(farmAt(start, data, 'in_sphinx4', 'p2'))
    const total = 1_234_567
    const whole = advance(start, data, total)

    let state = start
    const events: GameEvent[] = []
    const sizes = createRng(99)
    for (let left = total; left > 0; ) {
      const dt = Math.min(left, sizes.int(1, 5_000))
      const step = advance(state, data, dt)
      state = step.state
      events.push(...step.events)
      left -= dt
    }
    expect(state).toEqual(whole.state)
    expect(events).toEqual(whole.events)
    expect(new Set(whole.events.flatMap((e) => (e.kind === 'encounterEnd' ? [e.partyId] : [])))).toEqual(new Set(['p1', 'p2']))
  })

  it('gives the same state with events switched off, and no events', () => {
    const start = farming(3)
    const loud = advance(start, data, HOUR)
    const quiet = advance(start, data, HOUR, undefined, { collectEvents: false })
    expect(quiet.events).toEqual([])
    expect(quiet.state).toEqual(loud.state)
  })

  it('differs for another seed', () => {
    expect(advance(farming(1), data, HOUR).state.account.storage).not.toEqual(advance(farming(2), data, HOUR).state.account.storage)
  })
})

describe('advance: sharing and edges', () => {
  it('returns a character and a party that did nothing as the very same objects', () => {
    const start = deepFreeze(addCharacter(farming(), data, { ...KNIGHT, name: 'Idle' }).state)
    const { state } = advance(start, data, 600_000)
    expect(state.characters.c1).not.toBe(start.characters.c1)
    expect(state.characters.c2).toBe(start.characters.c2)
    expect(state.parties.p2).toBe(start.parties.p2)
    expect(state.parties.p1).not.toBe(start.parties.p1)
    expect(state.settings).toBe(start.settings)
    expect(state.account.storage.pieces.i1).toBe(start.account.storage.pieces.i1)
  })

  it('shares everything but the clock when nothing was due', () => {
    const start = deepFreeze(farming())
    const { state, events } = advance(start, data, 1_000)
    expect(events).toEqual([])
    expect(state).toEqual({ ...start, clockMs: 1_000 })
    expect(state.characters).toBe(start.characters)
    expect(state.parties).toBe(start.parties)
    expect(state.account).toBe(start.account)
  })

  it('does nothing for no time, negative time or a fraction of a millisecond', () => {
    const start = farming()
    expect(advance(start, data, 0).state).toBe(start)
    expect(advance(start, data, -5).state).toBe(start)
    expect(advance(start, data, 0.9).state).toBe(start)
    expect(advance(start, data, Number.NaN).state).toBe(start)
    expect(advance(start, data, 16.7).state.clockMs).toBe(16)
  })

  it('works out the watched parties blow by blow and the others by rates, with only summary events, when a watch list is given', () => {
    // Stage 4 Task 6 (contract A4): before it, every party was worked out blow by blow and the list only filtered
    // the events. Now `p1`, not watched, is advanced by measured rates.
    let start = addCharacter(farming(), data, { ...KNIGHT, name: 'Second' }).state
    start = farmAt(start, data, 'prt_fild08', 'p2')
    const all = advance(start, data, 600_000)
    const watched = advance(start, data, 600_000, ['p2'], { backgroundProgress: true })
    expect(new Set(all.events.map((e) => ('partyId' in e ? e.partyId : 'characterId' in e ? 'p' + e.characterId.slice(1) : null)))).toEqual(new Set(['p1', 'p2']))
    const ofP1 = watched.events.filter((e) => ('partyId' in e ? e.partyId === 'p1' : 'characterId' in e && e.characterId === 'c1'))
    const ofP2 = watched.events.filter((e) => ('partyId' in e ? e.partyId === 'p2' : 'characterId' in e && e.characterId === 'c2'))
    expect(ofP1.length + ofP2.length).toBe(watched.events.length)
    expect(ofP2.some((e) => e.kind === 'attack')).toBe(true)
    expect(ofP1.length).toBeGreaterThan(0)
    expect(ofP1.every((e) => ['levelUp', 'pointsSpent', 'partyWiped', 'partyHeld', 'restocked', 'restockFailed', 'drop', 'backgroundProgress'].includes(e.kind))).toBe(true)
    expect(watched.state.parties.p1?.encounter).toBeNull()
    expect(watched.state.parties.p1?.activity).toEqual({ kind: 'fighting', nextEncounterAtMs: null })
    expect(watched.state.parties.p1?.background?.measures).toBe(1)
    expect(watched.state.parties.p2?.background).toBeUndefined()
    expect(watched.state.clockMs).toBe(all.state.clockMs)
  })

  it('a background party leaves a watched party\'s rolls alone (review fix 9)', () => {
    // p1 a potion Swordman on pay_dun00 (it measures, wipes, walks to town by rates); p2 a Knight, watched.
    let start = potionSwordman(data, 'pay_dun00', 30, 30, 5)
    start = addCharacter(start, data, { ...KNIGHT, name: 'Watched' }).state
    start = farmAt(start, data, 'prt_fild08', 'p2')
    const idle: GameState = { ...start, parties: { ...start.parties, p1: { ...start.parties.p1!, targetMap: null, activity: { kind: 'idle' } } } }
    let busy = start
    let still = idle
    for (let n = 0; n < 240; n++) {
      busy = advance(busy, data, 30_000, ['p2']).state
      still = advance(still, data, 30_000, ['p2']).state
    }
    expect(busy.rngState).toBe(still.rngState)
    expect(busy.characters.c2).toEqual(still.characters.c2)
    expect(busy.parties.p2).toEqual(still.parties.p2)
    // The test means something: p1 really fought by rates (measured, and earned exp) while p2 fought blow by blow.
    expect(busy.parties.p1?.background?.measures).toBeGreaterThan(0)
    expect(busy.characters.c1?.baseExp).not.toBe(start.characters.c1?.baseExp)
    expect(busy.characters.c2?.baseExp).not.toBe(start.characters.c2?.baseExp)
  })

  it('a frame in which nothing is due returns the very same objects for parties nobody watches (review fix 2)', () => {
    let state = addCharacter(debugGame(1), data, KNIGHT).state
    state = addCharacter(state, data, { ...KNIGHT, name: 'B' }).state
    state = play(state, data, { kind: 'setPartyMap', partyId: 'p2', map: 'prt_fild08' })
    const a = advance(state, data, 16, ['p1']).state
    const b = advance(a, data, 16, ['p1'])
    // p1 idle and watched, p2 in town being served or walking, not watched: nothing is due for either.
    expect(['restocking', 'travelling']).toContain(a.parties.p2?.activity.kind)
    expect(b.state.parties.p2).toBe(a.parties.p2)
    expect(b.state.parties.p1).toBe(a.parties.p1)
    expect(b.state.characters).toBe(a.characters)
    expect(a.parties.p2?.background).toBeUndefined()
    expect(b.events).toEqual([])
  })

  it('takes the death penalty at each wipe, is healed in town and comes back, and after three wipes in a row is held', () => {
    const { state: made } = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 20, jobLevel: 10 })
    const start = farmAt(grantExp(made, data, 'c1', 1_000, 500).state, data, 'in_sphinx4')
    const { state, events } = advance(start, data, 8 * HOUR)
    const deaths = events.filter((e) => e.kind === 'encounterEnd' && e.result === 'playersDead').length
    // Stage 4 Task 4: each death of the one member is a wipe; the third in a row holds the party in its town.
    expect(deaths).toBe(3)
    expect(events.filter((e) => e.kind === 'partyWiped')).toHaveLength(3)
    expect(events.filter((e) => e.kind === 'partyHeld')).toEqual([{ kind: 'partyHeld', atMs: expect.any(Number), partyId: 'p1', reason: 'wipes' }])
    expect(state.parties.p1).toMatchObject({ activity: { kind: 'held', reason: 'wipes' }, location: 'moc_ruins', wipeStreak: 3 })
    const lost = events.find((e) => e.kind === 'expLoss')
    const needed = data.expTable('Swordman', 'base')?.exp[19] as number
    expect(lost).toMatchObject({ characterId: 'c1', base: Math.trunc(needed / 100) })
    expect(characterIn(state, 'c1').baseExp).toBeLessThan(1_000)
    // No trip to town after a wipe (the party is there at once); a trip back after each of the first two.
    const trips = events.filter((e) => e.kind === 'travelStarted')
    expect(trips.filter((e) => e.kind === 'travelStarted' && e.reason === 'death')).toEqual([])
    expect(trips.filter((e) => e.kind === 'travelStarted' && e.reason === 'toMap' && e.from === 'moc_ruins')).toHaveLength(2)
  })

  it('a new Novice with a Knife wipes three times, is held, and is level 2 after the hour', () => {
    // Bare-handed, a level 1 Novice loses its first fight and spends the hour walking to town and back.
    // Owner 2026-12-11 rules (First Aid below 60% HP, rest below 70%): this one wipes three times in its first six
    // minutes and is held, so it only gains its first level in the hour. In this seed that is the First Aid rule, not
    // the rest threshold (measured 2026-12-11, 50 to 90% give the same hour): below 60% HP this level 1 Novice (40 HP)
    // casts First Aid (5 HP) turn after turn instead of hitting. Without that rule it is level 8. Over 8 seeds First
    // Aid helps (mean level 4.6 against 3.8); every seed wipes about three times whatever the rules.
    const made = play(debugGame(4), data, { kind: 'createCharacter', name: 'Newbie', gender: 'Female', hair: { style: 1, color: 1 } })
    const armed = play(made, data, { kind: 'setRates', expRate: 5_000, dropRate: 100 }, { kind: 'debugGiveItem', itemId: itemId(data, 'Knife') })
    const start = play(armed, data, { kind: 'equip', characterId: 'c1', pieceId: 'i1' })
    const { state, events } = advance(farmAt(start, data, 'prt_fild08'), data, HOUR)
    const novice = characterIn(state, 'c1')
    expect(events.filter((e) => e.kind === 'partyWiped')).toHaveLength(3)
    expect(events.filter((e) => e.kind === 'partyHeld')).toHaveLength(1)
    expect(novice.baseLevel).toBe(2)
    expect(events.filter((e) => e.kind === 'levelUp').at(-1)).toMatchObject({ baseLevel: novice.baseLevel, jobLevel: novice.jobLevel })
    expect(novice.statPoints).toBe(data.statPoints.points[novice.baseLevel - 1])
  })
})

describe('grantExp, pickEncounter, mixSeed, playerFighter', () => {
  it('grantExp runs level ups, fills HP and SP, and reports both events at the time given', () => {
    const start = deepFreeze(play(debugGame(), data, { kind: 'createCharacter', name: 'A', gender: 'Male', hair: { style: 1, color: 1 } }))
    const hurt = { ...start, characters: { c1: { ...characterIn(start, 'c1'), hp: 1 } } }
    const { state, events } = grantExp(hurt, data, 'c1', 100, 20, 777)
    const after = characterIn(state, 'c1')
    expect(after.baseLevel).toBeGreaterThan(1)
    expect(after.hp).toBe(computeDerived(after, state, data).maxHp)
    expect(events).toEqual([
      { kind: 'exp', atMs: 777, characterId: 'c1', base: 100, job: 20 },
      { kind: 'levelUp', atMs: 777, characterId: 'c1', baseLevel: after.baseLevel, jobLevel: after.jobLevel, partyId: after.partyId }
    ])
    expect(grantExp(hurt, data, 'nobody', 100, 20)).toEqual({ state: hurt, events: [] })
    expect(grantExp(hurt, data, 'c1', 1, 0).events).toEqual([{ kind: 'exp', atMs: 0, characterId: 'c1', base: 1, job: 0 }])
  })

  it('pickEncounter gives one monster of the map', () => {
    const picked = pickEncounter('prt_fild08', createRng(1), data)
    expect(picked).toHaveLength(1)
    expect(data.spawnsOn('prt_fild08').map((s) => s.mobId)).toContain(picked[0])
    expect(pickEncounter('prt_in', createRng(1), data)).toEqual([])
  })

  it('mixSeed is a steady 32-bit mix that tells its inputs apart', () => {
    const seen = new Set<number>()
    for (let a = 0; a < 50; a++) for (let b = 0; b < 50; b++) seen.add(mixSeed(a, b))
    expect(seen.size).toBe(2_500)
    for (const value of seen) expect(Number.isInteger(value) && value >= 0 && value <= 0xffffffff).toBe(true)
    expect(mixSeed(123, 456)).toBe(mixSeed(123, 456))
    expect(mixSeed(1, 2)).not.toBe(mixSeed(2, 1))
  })

  it('playerFighter always equals the fighter worked out from scratch, whatever was remembered', () => {
    const fresh = (s: GameState) => toCombatant(characterIn(s, 'c1'), computeDerived(characterIn(s, 'c1'), s, data))
    let state = addCharacter(debugGame(), data, KNIGHT).state
    const check = () => expect(playerFighter(characterIn(state, 'c1'), state, data)).toEqual(fresh(state))

    check()
    expect(playerFighter(characterIn(state, 'c1'), state, data)).toBe(playerFighter(characterIn(state, 'c1'), state, data))
    state = grantExp(state, data, 'c1', 10, 10).state
    check()
    state = play(state, data, { kind: 'raiseStat', characterId: 'c1', stat: 'dex' })
    check()
    state = play(state, data, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 70 })
    check()
    // The same piece id, refined: only the piece object changed.
    const pieces = state.account.storage.pieces
    state = { ...state, account: { ...state.account, storage: { ...state.account.storage, pieces: { ...pieces, i3: { ...pieces.i3!, refine: 10 } } } } }
    check()
    state = play(state, data, { kind: 'debugGiveItem', itemId: itemId(data, 'Blade_') }, { kind: 'equip', characterId: 'c1', pieceId: 'i4' })
    check()
    state = { ...state, characters: { c1: { ...characterIn(state, 'c1'), hp: 5, sp: 1 } } }
    check()
    // A second character built on the same stats object must not get the first one's fighter.
    const twin = { ...characterIn(state, 'c1'), id: 'c2', equipment: {} }
    expect(playerFighter(twin, state, data)).toEqual(toCombatant(twin, computeDerived(twin, state, data)))
  })
})
