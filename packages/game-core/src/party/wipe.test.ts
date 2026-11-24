import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, characterIn, debugGame, farmAt, KNIGHT, pieceOf, play } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import type { GameEvent } from '../fight/events.ts'
import { deepFreeze, itemId } from '../fight/test-kit.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { SKILL } from '../skills/ids.ts'
import type { Character, GameState, Party, SkillRule } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { shortestRoute, travelMs } from '../world/map-graph.ts'
import { townOf } from '../world/town.ts'

const data = loadTestData()
const HOUR = 3_600_000
const NOVICE: Build = { job: 'Novice', baseLevel: 1, jobLevel: 1 }

const of = <K extends GameEvent['kind']>(events: GameEvent[], kind: K): Extract<GameEvent, { kind: K }>[] =>
  events.filter((e): e is Extract<GameEvent, { kind: K }> => e.kind === kind)
const party = (state: GameState, id = 'p1'): Party => state.parties[id] as Party
const rule = (id: string, when: SkillRule['when'], then: SkillRule['then']): SkillRule => ({ id, when, then })

/** A game whose party `p1` holds the builds given, `c1`, `c2` … in that order. */
function partyOf(seed: number, ...builds: Build[]): GameState {
  let state = debugGame(seed)
  for (const build of builds) {
    const added = addCharacter(state, data, build)
    state = added.state
    if (added.id !== 'c1') state = play(state, data, { kind: 'assignToParty', characterId: added.id, partyId: 'p1' })
  }
  return state
}

function withChanges(state: GameState, id: string, changes: Partial<Character>): GameState {
  return { ...state, characters: { ...state.characters, [id]: { ...characterIn(state, id), ...changes } } }
}

function withParty(state: GameState, changes: Partial<Party>, id = 'p1'): GameState {
  return { ...state, parties: { ...state.parties, [id]: { ...party(state, id), ...changes } } }
}

/** Advances a second at a time until `done` holds; every step must move the clock by exactly 1,000 ms. */
function until(state: GameState, done: (state: GameState, events: GameEvent[]) => boolean, limitMs = 4 * HOUR): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  const end = state.clockMs + limitMs
  while (!done(state, events)) {
    if (state.clockMs >= end) throw new Error('the awaited moment never came')
    const step = advance(state, data, 1_000)
    expect(step.state.clockMs).toBe(state.clockMs + 1_000)
    state = step.state
    events.push(...step.events)
  }
  return { state, events }
}

describe('a party wipe, the trip back and the hold after three in a row (design 6.4)', () => {
  it('two level 1 Novices sent to in_sphinx4: in town at once after each wipe, back from moc_ruins after the first two, held after the third', () => {
    let state = partyOf(1, NOVICE, NOVICE)
    state = play(state, data, { kind: 'setPartyMap', partyId: 'p1', map: 'in_sphinx4' })
    const town = townOf(data, 'in_sphinx4')
    expect(town).toBe('moc_ruins')
    expect(party(state).town).toBe(town)
    const back = shortestRoute(data, 'moc_ruins', 'in_sphinx4')
    if (back === null) throw new Error('no route back')

    const { state: held, events } = until(state, (s) => party(s).activity.kind === 'held', 6 * HOUR)
    const ends = of(events, 'encounterEnd').filter((e) => e.result === 'playersDead')
    const wipes = of(events, 'partyWiped')
    expect(ends).toHaveLength(3)
    expect(wipes.map((w) => [w.atMs, w.town, w.wipeStreak])).toEqual(ends.map((e, n) => [e.atMs, town, n + 1]))
    for (const [n, wipe] of wipes.entries()) {
      // Every member died in this fight (between the previous wipe and this one): one death each, and the last is the wipe.
      const since = wipes[n - 1]?.atMs ?? -1
      const deaths = of(events, 'death').filter((d) => d.atMs > since && d.atMs <= wipe.atMs && (d.id === 'c1' || d.id === 'c2'))
      expect(deaths.map((d) => d.id).sort()).toEqual(['c1', 'c2'])
      expect(deaths[deaths.length - 1]?.atMs).toBe(wipe.atMs)
    }
    // After the first and the second: served for 10 s in moc_ruins, then the walk back along the shortest route.
    const trips = of(events, 'travelStarted').filter((t) => t.from === 'moc_ruins')
    expect(trips).toHaveLength(2)
    for (const [n, trip] of trips.entries()) {
      expect(trip).toMatchObject({ atMs: (wipes[n]?.atMs ?? 0) + tuning.townServiceMs, to: 'map', reason: 'toMap', route: back, zeny: 0 })
      expect(trip.arriveAtMs - trip.atMs).toBe(travelMs(back))
    }
    // After the third: served, healed, and held - one partyHeld event.
    expect(of(events, 'partyHeld')).toEqual([{ kind: 'partyHeld', atMs: (wipes[2]?.atMs ?? 0) + tuning.townServiceMs, partyId: 'p1', reason: 'wipes' }])
    expect(party(held)).toMatchObject({ activity: { kind: 'held', reason: 'wipes' }, location: 'moc_ruins', wipeStreak: 3, encounter: null })
    for (const id of ['c1', 'c2']) {
      const novice = characterIn(held, id)
      expect(novice.hp).toBe(playerFighter(novice, held, data).maxHp)
    }
    // Held, it stays: an hour later nothing has changed but the clock.
    const later = advance(held, data, HOUR)
    expect(later.events).toEqual([])
    expect(party(later.state)).toBe(party(held))

    // resumeParty: the streak is 0 and the party walks back.
    const resumed = applyCommand(held, data, { kind: 'resumeParty', partyId: 'p1' })
    expect(resumed.error).toBeNull()
    expect(party(resumed.state)).toMatchObject({ wipeStreak: 0, wipeFreeFightMs: 0, activity: { kind: 'travelling', to: 'map', route: back } })
    expect(applyCommand(resumed.state, data, { kind: 'resumeParty', partyId: 'p1' }).error).toMatchObject({ kind: 'rule', rule: 'notHeld' })
    expect(applyCommand(held, data, { kind: 'resumeParty', partyId: 'p9' }).error).toMatchObject({ kind: 'unknownParty' })
  })

  it('resumeParty after a failed restock serves the party again, with the streak at 0', () => {
    const state = withParty(partyOf(1, NOVICE), { activity: { kind: 'held', reason: 'restockFailed' }, targetMap: 'prt_fild08', wipeStreak: 2 })
    const resumed = play(state, data, { kind: 'resumeParty', partyId: 'p1' })
    expect(party(resumed)).toMatchObject({ wipeStreak: 0, activity: { kind: 'restocking', doneAtMs: state.clockMs + tuning.townServiceMs } })
  })

  it('two wipes, then 600,000 ms of fighting without one, then a wipe: the streak is 1', () => {
    // A Knight at 1 HP put on in_sphinx4 (no command, so nothing sets the streak back) dies in its first fight.
    const wipeOnce = (state: GameState): GameState => {
      const doomed = withChanges(farmAt(state, data, 'in_sphinx4'), 'c1', { hp: 1 })
      return until(doomed, (_, events) => of(events, 'partyWiped').length > 0).state
    }
    let state = partyOf(2, KNIGHT)
    state = wipeOnce(state)
    state = wipeOnce(state)
    expect(party(state).wipeStreak).toBe(2)

    // Farming prt_fild08 at full HP, where the Knight never dies: fighting time adds up, searches and rests do not.
    state = withChanges(farmAt(state, data, 'prt_fild08'), 'c1', { hp: playerFighter(characterIn(state, 'c1'), state, data).maxHp })
    let fought = 0
    let events: GameEvent[] = []
    for (let guard = 0; party(state).wipeStreak > 0; guard++) {
      if (guard > 120) throw new Error('the streak never went back to 0')
      const step = advance(state, data, 60_000)
      state = step.state
      events = [...events, ...step.events]
      expect(of(step.events, 'partyWiped')).toEqual([])
      if (party(state).wipeStreak > 0) expect(party(state).wipeFreeFightMs).toBeLessThan(tuning.wipeStreakResetMs)
    }
    const starts = of(events, 'encounterStart')
    const ends = of(events, 'encounterEnd')
    for (const [n, end] of ends.entries()) fought += end.atMs - (starts[n]?.atMs ?? 0)
    expect(fought).toBeGreaterThanOrEqual(tuning.wipeStreakResetMs)
    // The streak went back in the very minute in which the fights reached 600,000 ms.
    const crossing = ends.find((_, n) => ends.slice(0, n + 1).reduce((sum, end, k) => sum + end.atMs - (starts[k]?.atMs ?? 0), 0) >= tuning.wipeStreakResetMs)
    expect(crossing?.atMs).toBeGreaterThan(state.clockMs - 60_000)
    expect(crossing?.atMs).toBeLessThanOrEqual(state.clockMs)
    expect(party(state)).toMatchObject({ wipeStreak: 0, wipeFreeFightMs: 0 })

    state = wipeOnce(state)
    expect(party(state).wipeStreak).toBe(1)
  })
})

describe('the streak returns to 0 when the player does something about it (applyCommand)', () => {
  /** A Knight's party with two wipes behind it, farming prt_fild08, and a second character in its own party. */
  function streaked(): GameState {
    let state = addCharacter(debugGame(), data, KNIGHT).state
    state = addCharacter(state, data, { job: 'Swordman', baseLevel: 20, jobLevel: 10 }).state
    state = play(state, data, { kind: 'debugGiveItem', itemId: itemId(data, 'Blade') })
    state = farmAt(state, data, 'prt_fild08')
    return deepFreeze(withParty(state, { wipeStreak: 2, wipeFreeFightMs: 120_000 }))
  }
  const after = (state: GameState, command: Parameters<typeof applyCommand>[2]): Party => {
    const result = applyCommand(state, data, command)
    expect(result.error).toBeNull()
    return party(result.state)
  }

  it('setPartyMap, equip, setSkillRules and assignToParty each set it back', () => {
    const state = streaked()
    expect(after(state, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild07' })).toMatchObject({ wipeStreak: 0, wipeFreeFightMs: 0 })
    expect(after(state, { kind: 'equip', characterId: 'c1', pieceId: pieceOf(state, data, 'Blade').id })).toMatchObject({ wipeStreak: 0 })
    const rules = [rule('bash', { kind: 'always' }, { kind: 'skill', skillId: SKILL.SM_BASH, level: 1 })]
    expect(after(state, { kind: 'setSkillRules', characterId: 'c1', rules })).toMatchObject({ wipeStreak: 0 })
    expect(after(state, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })).toMatchObject({ wipeStreak: 0 })
  })

  it('a command that changes nothing about the party or its members keeps it', () => {
    const state = streaked()
    expect(after(state, { kind: 'setRates', expRate: 200, dropRate: 100 })).toMatchObject({ wipeStreak: 2, wipeFreeFightMs: 120_000 })
    expect(after(state, { kind: 'renameParty', partyId: 'p1', name: 'Again' })).toMatchObject({ wipeStreak: 2 })
    // The other character's gear is not this party's business.
    expect(after(state, { kind: 'equip', characterId: 'c2', pieceId: pieceOf(state, data, 'Blade').id })).toMatchObject({ wipeStreak: 2 })
    // A refused command changes nothing at all.
    expect(applyCommand(state, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prontera' }).state).toBe(state)
  })
})

describe('Review Focus 3: every member dead or sitting when a monster joins', () => {
  it('all members dead before a joiner arrives: the wipe is handled once, the joiner is gone with the fight, and time passes', () => {
    // Two Novices resumed again and again on in_sphinx4 until some fight ends while a joiner is still on its way.
    let state = play(partyOf(3, NOVICE, NOVICE), data, { kind: 'setPartyMap', partyId: 'p1', map: 'in_sphinx4' })
    let found = false
    const all: GameEvent[] = []
    // Up to 120 rounds (was 40): the monster skills of stage 5 move the rolls, and the first such fight comes later.
    for (let round = 0; round < 120 && !found; round++) {
      const step = until(state, (s, events) => party(s).activity.kind === 'held' || of(events, 'partyWiped').length > 0)
      state = step.state
      all.push(...step.events)
      const wipe = of(step.events, 'partyWiped')[0]
      if (wipe !== undefined && wipe.wipeStreak < tuning.wipesBeforeHold) {
        const late = of(step.events, 'monsterJoined').filter((j) => j.arrivesAtMs > wipe.atMs && j.atMs <= wipe.atMs)
        if (late.length > 0) {
          found = true
          expect(party(state).activity).toMatchObject({ kind: 'restocking' })
          // Until the next fight starts nobody attacks (the pending joiner went with the wiped fight), and that fight
          // holds only monsters made for it: none arrives before it began, and all are the ones it lists or that joined it.
          const next = until(state, (_, events) => of(events, 'encounterStart').length > 0)
          const start = of(next.events, 'encounterStart')[0]
          if (start === undefined) throw new Error('no next fight')
          expect(start.atMs).toBeGreaterThan(wipe.atMs)
          expect(of(next.events, 'attack').filter((e) => e.atMs < start.atMs)).toEqual([])
          const fresh = party(next.state).encounter
          if (fresh === null) throw new Error('no fight under way')
          const joinedIds = of(next.events, 'monsterJoined').filter((j) => j.atMs >= start.atMs).map((j) => j.combatantId)
          for (const monster of fresh.monsters) {
            expect(monster.hp).toBeGreaterThan(0)
            expect([...start.monsters.map((m) => m.id), ...joinedIds]).toContain(monster.id)
            expect(monster.arrivesAtMs ?? start.atMs).toBeGreaterThanOrEqual(start.atMs)
          }
          for (const joined of late) expect(joined.arrivesAtMs).toBeLessThan(start.atMs)
        }
      }
      if (party(state).activity.kind === 'held') state = play(state, data, { kind: 'resumeParty', partyId: 'p1' })
    }
    expect(found).toBe(true)
    expect(of(all, 'partyWiped')).toHaveLength(of(all, 'encounterEnd').filter((e) => e.result === 'playersDead').length)
  })

  it('all living members sitting when a monster joins (restJoinPercent 25): they stand up and fight it, and time passes', () => {
    const tunable = tuning as { restJoinPercent: number }
    tunable.restJoinPercent = 25
    try {
      // A Swordman who sits below 50% HP on pay_dun00 (Zombies and Familiars are aggressive).
      const SWORDMAN: Build = { job: 'Swordman', baseLevel: 40, jobLevel: 30, stats: { str: 40, vit: 30 }, gear: ['Blade_'] }
      let state = partyOf(4, SWORDMAN)
      state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('sit', { kind: 'selfHpBelow', percent: 50 }, { kind: 'sit' })] })
      state = farmAt(state, data, 'pay_dun00')
      const ambushed = (events: GameEvent[]): boolean =>
        of(events, 'stood').some((s) => of(events, 'encounterStart').some((e) => e.atMs === s.atMs))
      const { state: fighting, events } = until(state, (_, seen) => ambushed(seen))
      const stood = of(events, 'stood').find((s) => of(events, 'encounterStart').some((e) => e.atMs === s.atMs))
      const start = of(events, 'encounterStart').find((e) => e.atMs === stood?.atMs)
      const joined = of(events, 'monsterJoined').filter((j) => j.atMs === start?.atMs)
      // The rest's first tick gave its HP back before the first look for wanderers.
      const regen = events.findIndex((e) => e.kind === 'regen' && e.atMs === stood?.atMs)
      expect(regen).toBeGreaterThanOrEqual(0)
      expect(regen).toBeLessThan(events.findIndex((e) => e === stood))
      expect(joined.length).toBeGreaterThan(0)
      expect(start?.monsters.map((m) => m.id)).toEqual(joined.map((j) => j.combatantId))
      expect(party(fighting).activity).toEqual({ kind: 'fighting', nextEncounterAtMs: null })
      // It is not full: the rest was cut short.
      expect(stood?.hp).toBeLessThan(playerFighter(characterIn(fighting, 'c1'), fighting, data).maxHp)
      // The Swordman attacks the newcomer once it has arrived, and not before.
      const fight = until(fighting, (s) => party(s).encounter === null)
      const first = joined[0]
      const blows = of(fight.events, 'attack').filter((a) => a.sourceId === 'c1' && a.targetId === first?.combatantId)
      expect(blows.length).toBeGreaterThan(0)
      for (const blow of blows) expect(blow.atMs).toBeGreaterThanOrEqual(first?.arrivesAtMs ?? Infinity)
    } finally {
      tunable.restJoinPercent = 0
    }
  })
})

describe('a rest with restJoinPercent 0 (the default)', () => {
  it('uses no random roll while the party sits, and nobody wanders in', () => {
    const SWORDMAN: Build = { job: 'Swordman', baseLevel: 40, jobLevel: 30, stats: { str: 40, vit: 30 }, gear: ['Blade_'] }
    let state = partyOf(4, SWORDMAN)
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('sit', { kind: 'selfHpBelow', percent: 50 }, { kind: 'sit' })] })
    state = farmAt(state, data, 'pay_dun00')
    let sittingSteps = 0
    for (let n = 0; n < 4 * 3_600; n++) {
      const step = advance(state, data, 1_000)
      if (party(state).activity.kind === 'resting' && party(step.state).activity.kind === 'resting') {
        sittingSteps++
        expect(step.state.rngState).toBe(state.rngState)
        expect(of(step.events, 'monsterJoined')).toEqual([])
      }
      state = step.state
    }
    expect(sittingSteps).toBeGreaterThan(30)
  })
})

describe('the whole game with joiners and wipes, however time is sliced', () => {
  it('a 3-member party on pay_dun00 for 3 hours: one call = 180 calls of a minute, with a save and load halfway', () => {
    // Swordman level 15 (was 20): the rolls moved with the monster skills of stage 5, and this party wipes in the 3 hours.
    const SWORDMAN: Build = { job: 'Swordman', baseLevel: 15, jobLevel: 20, stats: { str: 20, agi: 10, vit: 15 }, gear: ['Blade_'] }
    const ACOLYTE: Build = { job: 'Acolyte', baseLevel: 25, jobLevel: 20, stats: { int: 20, dex: 10, vit: 10 }, gear: ['Club'], skills: { AL_HEAL: 3 } }
    const ARCHER: Build = { job: 'Archer', baseLevel: 25, jobLevel: 20, stats: { dex: 25, agi: 15 }, gear: ['Bow'], ammo: 'Arrow' }
    let start = partyOf(21, SWORDMAN, ACOLYTE, ARCHER)
    start = play(
      start,
      data,
      { kind: 'setSkillRules', characterId: 'c1', rules: [rule('sit', { kind: 'selfHpBelow', percent: 40 }, { kind: 'sit' })] },
      {
        kind: 'setSkillRules',
        characterId: 'c2',
        rules: [
          rule('heal', { kind: 'allyHpBelow', percent: 50 }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 3 }),
          rule('sit', { kind: 'selfSpBelow', percent: 20 }, { kind: 'sit' })
        ]
      }
    )
    start = deepFreeze(farmAt(start, data, 'pay_dun00'))
    // With the rest ambush on (restJoinPercent 25), so that the 3 hours hold wipes and interrupted rests.
    const tunable = tuning as { restJoinPercent: number }
    tunable.restJoinPercent = 25
    try {
      sliced(start)
    } finally {
      tunable.restJoinPercent = 0
    }
  })
})

function sliced(start: GameState): void {
  {
    const total = 3 * HOUR
    const whole = advance(start, data, total)
    expect(of(whole.events, 'monsterJoined').length).toBeGreaterThan(0)
    expect(of(whole.events, 'partyWiped').length).toBeGreaterThan(0)

    let state = start
    const events: GameEvent[] = []
    for (let minute = 0; minute < 180; minute++) {
      const step = advance(state, data, 60_000)
      state = step.state
      events.push(...step.events)
      if (minute === 89) {
        const loaded = parseSave(serializeSave(state))
        if (!('state' in loaded)) throw new Error(`the save did not load: ${loaded.detail}`)
        state = loaded.state
      }
    }
    expect(state).toEqual(whole.state)
    expect(events).toEqual(whole.events)
  }
}
