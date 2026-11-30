import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import type { GameEvent } from '../fight/events.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import { placeOf } from '../party/activity.ts'
import { routeForParty } from '../party/travel.ts'
import type { GameState, Party, RestockRule } from '../state/types.ts'
import { advance } from './advance.ts'
import { applyCommand } from './commands.ts'
import { playerFighter } from './fighter.ts'
import { addCharacter, characterIn, debugGame, farmAt, KNIGHT, play } from './test-kit.ts'
import type { Build } from './test-kit.ts'

const data = loadTestData()
const RED_POTION = 501
const HOUR = 3_600_000

const of = <K extends GameEvent['kind']>(events: GameEvent[], kind: K): Extract<GameEvent, { kind: K }>[] =>
  events.filter((e): e is Extract<GameEvent, { kind: K }> => e.kind === kind)
const party = (state: GameState): Party => state.parties.p1 as Party
const potions = (state: GameState): number => characterIn(state, 'c1').carried[RED_POTION] ?? 0

/** A Knight on prt_fild08 (its town is Izlude, one map away) with a restock list and some zeny. */
function stocked(zeny: number, rules: RestockRule[] = [{ itemId: RED_POTION, amount: 50 }], build: Build = KNIGHT): GameState {
  let state = addCharacter(debugGame(), data, build).state
  if (zeny > 0) state = play(state, data, { kind: 'debugGiveZeny', amount: zeny })
  return farmAt(play(state, data, { kind: 'setRestock', characterId: 'c1', rules }), data, 'prt_fild08')
}

/** Advances in steps of a second until the party does `kind`, and gives the state and every event on the way. */
function until(state: GameState, kind: Party['activity']['kind'], limitMs = HOUR): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  const end = state.clockMs + limitMs
  while (party(state).activity.kind !== kind) {
    if (state.clockMs >= end) throw new Error(`the party never came to be ${kind}; it is ${party(state).activity.kind}`)
    const step = advance(state, data, 1_000)
    state = step.state
    events.push(...step.events)
  }
  return { state, events }
}

describe('out of a restock item: to town and back', () => {
  it('walks to town (120 s), is served (10 s), buys 50 potions for 2,500 zeny and walks back', () => {
    const start = stocked(10_000)
    const trip = until(start, 'travelling')
    const left = of(trip.events, 'travelStarted')[0]
    // It has no potion from the start, so it leaves as soon as its first fight is over.
    expect(of(trip.events, 'encounterEnd')).toHaveLength(1)
    expect(left).toMatchObject({ from: 'prt_fild08', route: ['izlude'], to: 'town', reason: 'restock', partyId: 'p1' })
    expect((left?.arriveAtMs ?? 0) - (left?.atMs ?? 0)).toBe(120_000)

    const { state, events } = until(trip.state, 'fighting')
    const all = [...trip.events, ...events]
    const [toTown, toMap] = of(all, 'travelStarted')
    const [inTown, onMap] = of(all, 'arrived')
    expect(inTown).toEqual({ kind: 'arrived', atMs: toTown?.arriveAtMs, partyId: 'p1', map: 'izlude', at: 'town' })
    expect(of(all, 'restocked')).toEqual([
      {
        kind: 'restocked',
        atMs: (inTown?.atMs ?? 0) + 10_000,
        partyId: 'p1',
        town: 'izlude',
        bought: [{ characterId: 'c1', itemId: RED_POTION, fromStorage: 0, fromShop: 50 }],
        zenySpent: 2_500
      }
    ])
    expect(toMap).toMatchObject({ atMs: (inTown?.atMs ?? 0) + 10_000, from: 'izlude', route: ['prt_fild08'], to: 'map', reason: 'toMap' })
    expect(onMap).toMatchObject({ atMs: (toMap?.atMs ?? 0) + 120_000, map: 'prt_fild08', at: 'map' })
    expect(potions(state)).toBe(50)
    expect(state.account.zeny).toBe(7_500)
    expect(party(state)).toMatchObject({ location: 'prt_fild08', town: 'izlude', targetMap: 'prt_fild08' })
    expect(of(all, 'restockFailed')).toEqual([])
  })

  it('heals in town: the Knight comes back at full HP', () => {
    const hurt = stocked(10_000)
    // Isolate healing in town: this character deliberately has no between-fight rest rule.
    const wounded = { ...hurt, characters: { c1: { ...characterIn(hurt, 'c1'), hp: 10, skillRules: [] } } }
    const served = until(until(wounded, 'restocking').state, 'travelling')
    expect(characterIn(served.state, 'c1').hp).toBe(playerFighter(characterIn(served.state, 'c1'), served.state, data).maxHp)
    expect(of(served.events, 'regen')[0]).toMatchObject({ characterId: 'c1', hp: characterIn(served.state, 'c1').hp })
  })

  it('buys what the zeny allows: 20 potions for 1,000 zeny', () => {
    const { state } = until(until(stocked(1_000), 'travelling').state, 'fighting')
    expect(potions(state)).toBe(20)
    expect(state.account.zeny).toBe(0)
  })

  it('takes from the shared storage first: with 30 potions there it buys only 20', () => {
    const start = play(stocked(10_000), data, { kind: 'debugGiveItem', itemId: RED_POTION, amount: 30 })
    const { state, events } = until(until(start, 'travelling').state, 'fighting')
    expect(of(events, 'restocked')[0]?.bought).toEqual([{ characterId: 'c1', itemId: RED_POTION, fromStorage: 30, fromShop: 20 }])
    expect(potions(state)).toBe(50)
    expect(state.account.zeny).toBe(9_000)
    expect(state.account.storage.stacks[RED_POTION]).toBeUndefined()
  })

  it('the third wipe and a failed restock together: restockFailed is reported with what is missing, then the party is held for wipes', () => {
    const served = until(stocked(0), 'restocking').state
    const third = { ...served, parties: { ...served.parties, p1: { ...party(served), wipeStreak: 3 } } }
    const { state, events } = until(third, 'held')
    expect(party(state).activity).toEqual({ kind: 'held', reason: 'wipes' })
    expect(of(events, 'restockFailed')).toEqual([
      { kind: 'restockFailed', atMs: expect.any(Number), partyId: 'p1', missing: [{ characterId: 'c1', itemId: RED_POTION }] }
    ])
    const kinds = events.map((e) => e.kind)
    expect(kinds.indexOf('restockFailed')).toBeLessThan(kinds.indexOf('partyHeld'))
  })

  it('never loads a character past 49% of its weight limit', () => {
    // A level 1 Novice carries 2,030; 49% is 994.7, its starter kit weighs 50 and a Red Potion 7: 134 of the 500 asked for.
    const novice: Build = { job: 'Novice', baseLevel: 1, jobLevel: 1 }
    const start = stocked(100_000, [{ itemId: RED_POTION, amount: 500 }], novice)
    const served = until(until(start, 'restocking', 8 * HOUR).state, 'travelling')
    expect(potions(served.state)).toBe(134)
    expect(served.state.account.zeny).toBe(100_000 - 134 * 50)
  })

  it('stays in town when it cannot get an item at all, and tries again when the player buys, or changes the list', () => {
    const { state: stuck, events } = until(stocked(0), 'held')
    expect(party(stuck)).toMatchObject({ activity: { kind: 'held', reason: 'restockFailed' }, location: 'izlude' })
    expect(of(events, 'restockFailed')).toEqual([
      { kind: 'restockFailed', atMs: expect.any(Number), partyId: 'p1', missing: [{ characterId: 'c1', itemId: RED_POTION }] }
    ])
    // Nothing moves a held party.
    expect(advance(stuck, data, HOUR).state.parties.p1).toBe(stuck.parties.p1)

    const bought = play(stuck, data, { kind: 'debugGiveZeny', amount: 500 }, { kind: 'buy', itemId: RED_POTION, amount: 10 })
    expect(party(bought).activity).toEqual({ kind: 'restocking', doneAtMs: bought.clockMs + 10_000 })
    const back = until(bought, 'fighting')
    expect(potions(back.state)).toBe(10)
    expect(back.state.account.storage.stacks[RED_POTION]).toBeUndefined()

    const relisted = play(stuck, data, { kind: 'setRestock', characterId: 'c1', rules: [] })
    expect(party(relisted).activity.kind).toBe('restocking')
    expect(party(until(relisted, 'fighting').state).location).toBe('prt_fild08')
  })

  it('does not go to town for a line switched off, or while it still carries some', () => {
    const off = advance(stocked(1_000, [{ itemId: RED_POTION, amount: 0 }]), data, HOUR)
    expect(of(off.events, 'travelStarted')).toEqual([])
    const carrying = play(stocked(1_000), data, { kind: 'debugGiveItem', itemId: RED_POTION, amount: 1 }, { kind: 'carryItem', characterId: 'c1', itemId: RED_POTION, amount: 1 })
    expect(of(advance(carrying, data, HOUR).events, 'travelStarted')).toEqual([])
  })
})

describe('death: to town and back', () => {
  const weak: Build = { job: 'Swordman', baseLevel: 20, jobLevel: 10 }

  it('a wipe puts the dead in their town at once (stage 4 Task 4), raises them there and walks back to the map', () => {
    const start = farmAt(addCharacter(debugGame(), data, weak).state, data, 'in_sphinx4')
    const dead = until(start, 'restocking')
    const end = of(dead.events, 'encounterEnd').at(-1)
    expect(end?.result).toBe('playersDead')
    // No trip: the party is in its town the moment the last member falls.
    expect(of(dead.events, 'travelStarted')).toEqual([])
    expect(of(dead.events, 'partyWiped')).toEqual([{ kind: 'partyWiped', atMs: end?.atMs, partyId: 'p1', town: 'moc_ruins', wipeStreak: 1 }])
    expect(party(dead.state)).toMatchObject({ town: 'moc_ruins', location: 'moc_ruins', wipeStreak: 1 })
    expect(party(dead.state).activity).toEqual({ kind: 'restocking', doneAtMs: (end?.atMs ?? 0) + 10_000 })
    expect(characterIn(dead.state, 'c1').hp).toBe(0)
    const back = until(dead.state, 'travelling')
    const out = of(back.events, 'travelStarted')[0]
    expect(out).toMatchObject({ reason: 'toMap', from: 'moc_ruins', atMs: (end?.atMs ?? 0) + 10_000 })
    expect(out?.route.at(-1)).toBe('in_sphinx4')
    const swordman = characterIn(back.state, 'c1')
    expect(swordman.hp).toBe(playerFighter(swordman, back.state, data).maxHp)
    expect(party(until(back.state, 'fighting').state).location).toBe('in_sphinx4')
  })
})

describe('the whole loop, however time is sliced', () => {
  it('gives the same state and events in one call and in calls of a second', () => {
    // A Swordman who drinks potions on pay_dun00: it runs out, restocks, and now and then dies.
    // Level 30 (was 22): with the monster skills of stage 5 a level 22 Swordman is held after three wipes before it
    // has restocked twice.
    const build: Build = { job: 'Swordman', baseLevel: 30, jobLevel: 10, stats: { str: 20, agi: 10 }, gear: ['Blade_'] }
    let start = addCharacter(debugGame(21), data, build).state
    start = play(
      start,
      data,
      { kind: 'debugGiveZeny', amount: 3_000 },
      { kind: 'setRestock', characterId: 'c1', rules: [{ itemId: RED_POTION, amount: 12 }] },
      { kind: 'setSkillRules', characterId: 'c1', rules: [{ id: 'r1', when: { kind: 'selfHpBelow', percent: 60 }, then: { kind: 'item', itemId: RED_POTION } }] }
    )
    start = deepFreeze(farmAt(start, data, 'pay_dun00'))
    const total = 3 * HOUR
    const whole = advance(start, data, total)

    let state = start
    const events: GameEvent[] = []
    for (let done = 0; done < total; done += 1_000) {
      const step = advance(state, data, 1_000)
      state = step.state
      events.push(...step.events)
    }
    expect(state).toEqual(whole.state)
    expect(events).toEqual(whole.events)
    // The run really went through the loop.
    expect(of(whole.events, 'travelStarted').filter((e) => e.reason === 'restock').length).toBeGreaterThan(1)
    expect(of(whole.events, 'restocked').length).toBeGreaterThan(1)
    expect(of(whole.events, 'itemUsed').length).toBeGreaterThan(12)
  })
})

describe('setPartyMap', () => {
  const create = { kind: 'createCharacter', name: 'Alice', gender: 'Female', hair: { style: 1, color: 1 } } as const
  const refusal = (state: GameState, map: string | null, partyId = 'p1') => applyCommand(state, data, { kind: 'setPartyMap', partyId, map }).error?.kind

  it('serves a party in town first, then walks it to the map, where the first fight is one search away', () => {
    const start = { ...play(debugGame(), data, create), clockMs: 5_000 }
    const sent = play(start, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    expect(party(sent)).toMatchObject({ targetMap: 'prt_fild08', town: 'izlude', location: 'prontera', activity: { kind: 'restocking', doneAtMs: 15_000 } })
    const walking = advance(sent, data, 10_000)
    expect(party(walking.state).activity).toEqual({ kind: 'travelling', route: ['prt_fild08'], arriveAtMs: 135_000, to: 'map' })
    expect(placeOf(party(walking.state), 100_000)).toBe('prontera')
    const there = advance(walking.state, data, 120_000)
    expect(party(there.state)).toMatchObject({ location: 'prt_fild08', activity: { kind: 'fighting', nextEncounterAtMs: 138_820 } })
    expect(of(there.events, 'arrived')).toEqual([{ kind: 'arrived', atMs: 135_000, partyId: 'p1', map: 'prt_fild08', at: 'map' }])
  })

  it('refuses a town, an unknown map, a map without monsters, a map no route leads to, and an unknown party', () => {
    const state = play(debugGame(), data, create)
    expect(refusal(state, 'prontera')).toBe('isTown')
    expect(refusal(state, 'morocc')).toBe('isTown')
    expect(refusal(state, 'nowhere')).toBe('unknownMap')
    expect(refusal(state, 'prt_in')).toBe('noMonsters')
    expect(refusal(state, 'iz_dun00')).toBe('noRoute')
    // Ayothaya's fields have a town of their own, but the ship from Alberta is not in the data.
    expect(refusal(state, 'ayo_fild01')).toBe('noRoute')
    expect(refusal(state, 'prt_fild08', 'p9')).toBe('unknownParty')
    expect(refusal(state, 'prt_fild08', 'toString')).toBe('unknownParty')
    expect(applyCommand(state, data, { kind: 'setPartyMap', partyId: 'p1', map: 'iz_dun00' }).state).toBe(state)
  })

  it('changes nothing when the party already farms that map', () => {
    const farming = advance(farmAt(addCharacter(debugGame(), data, KNIGHT).state, data, 'prt_fild08'), data, 60_000).state
    expect(play(farming, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })).toBe(farming)
  })

  it('walks straight from one map to the next between fights', () => {
    // Owner decision O2 (2026-11-30): sent away inside a fight it would lose it; looking for a monster it walks on.
    const state = farmAt(addCharacter(debugGame(), data, KNIGHT).state, data, 'in_sphinx4')
    expect(party(state)).toMatchObject({ encounter: null, activity: { kind: 'fighting' } })
    const sent = play(deepFreeze(state), data, { kind: 'setPartyMap', partyId: 'p1', map: 'in_sphinx3' })
    expect(party(sent)).toMatchObject({ encounter: null, targetMap: 'in_sphinx3', location: 'in_sphinx4', town: 'moc_ruins' })
    expect(party(sent).activity).toEqual({ kind: 'travelling', route: ['in_sphinx3'], arriveAtMs: state.clockMs + 120_000, to: 'map' })
  })

  it('starts a new trip from the last map a travelling party has reached', () => {
    const start = play(addCharacter(debugGame(), data, KNIGHT).state, data, { kind: 'setPartyMap', partyId: 'p1', map: 'in_sphinx4' })
    // 10 s of service, then two maps and a half of the nine.
    const onTheWay = advance(start, data, 10_000 + 300_000).state
    const route = party(onTheWay).activity.kind === 'travelling' ? party(onTheWay).activity : null
    expect(route).toMatchObject({ kind: 'travelling', to: 'map' })
    const reached = placeOf(party(onTheWay), onTheWay.clockMs)
    expect(reached).toBe('moc_fild01')
    const turned = play(onTheWay, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    expect(party(turned)).toMatchObject({ location: 'moc_fild01', targetMap: 'prt_fild08' })
    expect(party(turned).activity).toEqual({ kind: 'travelling', route: ['prt_fild08'], arriveAtMs: onTheWay.clockMs + 120_000, to: 'map' })
  })

  it('sends a party home with null: it walks to its town, is served there and stays', () => {
    const farming = advance(farmAt(addCharacter(debugGame(), data, KNIGHT).state, data, 'prt_fild08'), data, 60_000).state
    const sent = play(farming, data, { kind: 'setPartyMap', partyId: 'p1', map: null })
    expect(party(sent)).toMatchObject({ targetMap: null, encounter: null, activity: { kind: 'travelling', route: ['izlude'], to: 'town' } })
    const home = until(sent, 'idle')
    expect(party(home.state)).toMatchObject({ location: 'izlude', targetMap: null })
    expect(home.state.clockMs - farming.clockMs).toBe(130_000)
    const knight = characterIn(home.state, 'c1')
    expect(knight.hp).toBe(playerFighter(knight, home.state, data).maxHp)
    // Told again in town, it simply stays.
    expect(party(play(home.state, data, { kind: 'setPartyMap', partyId: 'p1', map: null })).activity).toEqual({ kind: 'idle' })
  })

  it('lets a wiped party being served in town finish its service, then walk to the new map it was given', () => {
    const start = farmAt(addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 20, jobLevel: 10 }).state, data, 'in_sphinx4')
    const dead = until(start, 'restocking').state
    const sent = play(dead, data, { kind: 'setPartyMap', partyId: 'p1', map: 'in_sphinx3' })
    expect(party(sent)).toMatchObject({ targetMap: 'in_sphinx3', activity: party(dead).activity, wipeStreak: 0 })
    const walking = until(sent, 'travelling')
    expect(party(walking.state).activity).toMatchObject({ to: 'map' })
    expect((party(walking.state).activity as { route: string[] }).route.at(-1)).toBe('in_sphinx3')
    expect(characterIn(walking.state, 'c1').hp).toBeGreaterThan(0)
  })
})

describe('Kafra on the way out of town (stage 4 Task 10)', () => {
  /** The Knight's party in Prontera, being served, about to set out for gef_fild10 (1 map by Kafra for 1,700 zeny, 5 on foot). */
  function servedInProntera(zeny: number): GameState {
    const added = addCharacter(debugGame(), data, KNIGHT).state
    const state = zeny > 0 ? play(added, data, { kind: 'debugGiveZeny', amount: zeny }) : added
    const waiting: Party = { ...party(state), town: 'prontera', location: 'prontera', targetMap: 'gef_fild10', activity: { kind: 'restocking', doneAtMs: state.clockMs + 1_000 } }
    return { ...state, parties: { ...state.parties, p1: waiting } }
  }
  const trip = (state: GameState) => of(advance(state, data, 5_000).events, 'travelStarted')[0]

  it('is on by default and takes the price when the trip starts: 1 map, 1,700 zeny, in the event', () => {
    const start = servedInProntera(5_000)
    expect(party(start).useKafra).toBe(true)
    const after = advance(start, data, 5_000)
    const left = of(after.events, 'travelStarted')[0]
    expect(left).toMatchObject({ from: 'prontera', route: ['gef_fild10'], to: 'map', reason: 'toMap', zeny: 1_700 })
    expect(after.state.account.zeny).toBe(3_300)
  })

  it('takes the shorter paid route it can afford: 1,699 zeny reach Geffen by Kafra (1,200) and walk on, 3 maps', () => {
    const after = advance(servedInProntera(1_699), data, 5_000)
    expect(of(after.events, 'travelStarted')[0]).toMatchObject({ route: ['geffen', 'gef_fild09', 'gef_fild10'], zeny: 1_200 })
    expect(after.state.account.zeny).toBe(499)
  })

  it('walks, 5 maps for nothing, when not even the cheapest Kafra is affordable', () => {
    const after = advance(servedInProntera(500), data, 5_000)
    expect(of(after.events, 'travelStarted')[0]).toMatchObject({ zeny: 0 })
    expect(of(after.events, 'travelStarted')[0]?.route).toHaveLength(5)
    expect(after.state.account.zeny).toBe(500)
  })

  it('walks when the party has Kafra switched off by setPartyOptions', () => {
    const off = applyCommand(servedInProntera(5_000), data, { kind: 'setPartyOptions', partyId: 'p1', useKafra: false })
    expect(off.error).toBeNull()
    expect(party(off.state).useKafra).toBe(false)
    expect(trip(off.state)).toMatchObject({ zeny: 0 })
    expect(trip(off.state)?.route).toHaveLength(5)
  })

  it('setPartyMap away from a town takes the Kafra route the purse pays for, and walks with Kafra off', () => {
    const start = play(farmAt(addCharacter(debugGame(), data, KNIGHT).state, data, 'prt_fild08'), data, { kind: 'debugGiveZeny', amount: 100_000 })
    const here = placeOf(party(start), start.clockMs)
    const kafra = routeForParty(start, data, party(start), here, 'gef_fild10')
    const walk = routeForParty(start, data, { ...party(start), useKafra: false }, here, 'gef_fild10')
    expect(kafra?.cost).toBeGreaterThan(0)
    expect(kafra?.route.length).toBeLessThan(walk?.route.length ?? 0)
    const sent = play(start, data, { kind: 'setPartyMap', partyId: 'p1', map: 'gef_fild10' })
    expect(party(sent).activity).toMatchObject({ kind: 'travelling', to: 'map', route: kafra?.route })
    expect(sent.account.zeny).toBe(start.account.zeny - (kafra?.cost ?? 0))
    const off = play(start, data, { kind: 'setPartyOptions', partyId: 'p1', useKafra: false })
    const walked = play(off, data, { kind: 'setPartyMap', partyId: 'p1', map: 'gef_fild10' })
    expect(party(walked).activity).toMatchObject({ route: walk?.route })
    expect(walked.account.zeny).toBe(start.account.zeny)
  })

  it('refuses setPartyOptions for an unknown party or a non-boolean, and changes nothing when it is already so', () => {
    const state = servedInProntera(0)
    expect(applyCommand(state, data, { kind: 'setPartyOptions', partyId: 'p9', useKafra: false }).error).toMatchObject({ kind: 'unknownParty' })
    expect(applyCommand(state, data, { kind: 'setPartyOptions', partyId: 'p1', useKafra: 'no' as unknown as boolean }).error).not.toBeNull()
    expect(applyCommand(state, data, { kind: 'setPartyOptions', partyId: 'p1', useKafra: true }).state).toBe(state)
  })
})
