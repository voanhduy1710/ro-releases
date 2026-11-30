import { describe, expect, it } from 'vitest'
import { catchUp, startCatchUp, stepCatchUp } from '../background/catch-up.ts'
import { predictAlerts } from '../background/predict.ts'
import type { GameData } from '../data/game-data.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { openDraft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { addCharacter, debugGame, farmAt, play } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import { monsterCombatant } from '../combat/monster.ts'
import { startEncounter } from '../fight/encounter.ts'
import type { GameEvent } from '../fight/events.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import { createRng } from '../rng.ts'
import { playerFighter } from '../engine/fighter.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { shapeProblem } from '../save/validate.ts'
import type { BossTimer, GameState, Party, SkillRule } from '../state/types.ts'
import { travelMs } from '../world/map-graph.ts'
import { bossOrderOf } from './hunt.ts'
import { bossSpawns } from './timers.ts'

const real = loadTestData()
const HOUR = 3_600_000
const MINUTE = 60_000
const PHREEONI = 1159
const PHREEONI_KEY = 'moc_fild17:1159'
const BAPHOMET_KEY = 'prt_maze03:1039'

/**
 * The real data with Phreeoni (moc_fild17, 120 minutes + up to 10) made weak enough for three level 99 Knights to kill
 * every time: these tests are about when a hunted boss is fought, not about how hard it is. Every other monster,
 * map and timer is the real one.
 */
const phreeoni = real.mob(PHREEONI)
if (phreeoni === undefined) throw new Error('no Phreeoni in the data')
const data: GameData = { ...real, mob: (id) => (id === PHREEONI ? { ...phreeoni, hp: 15_000, attackMin: 100, attackMax: 200 } : real.mob(id)) }

const KNIGHT99: Build = { job: 'Knight', baseLevel: 99, jobLevel: 50, stats: { str: 80, agi: 20, vit: 80, dex: 30 }, gear: ['Claymore'] }

const of = <K extends GameEvent['kind']>(events: readonly GameEvent[], kind: K): Extract<GameEvent, { kind: K }>[] =>
  events.filter((e): e is Extract<GameEvent, { kind: K }> => e.kind === kind)
const party = (state: GameState, id = 'p1'): Party => state.parties[id] as Party

/** Party p1 of `size` level 99 Knights who sit below half HP, farming `map`. */
function knights(size: number, map = 'prt_fild08', seed = 1, gameData: GameData = data): GameState {
  let state = debugGame(seed)
  for (let n = 0; n < size; n++) {
    const added = addCharacter(state, gameData, KNIGHT99)
    state = added.state
    if (added.id !== 'c1') state = play(state, gameData, { kind: 'assignToParty', characterId: added.id, partyId: 'p1' })
    const rules: SkillRule[] = [{ id: 's', when: { kind: 'selfHpBelow', percent: 50 }, then: { kind: 'sit' } }]
    state = play(state, gameData, { kind: 'setSkillRules', characterId: added.id, rules })
  }
  return farmAt(state, gameData, map)
}

/** The state with the boss of `key` dead until `respawnAtMs`. */
function deadUntil(state: GameState, key: string, respawnAtMs: number): GameState {
  const spawn = bossSpawns(data).get(key)
  if (spawn === undefined) throw new Error(`no boss ${key}`)
  const timer: BossTimer = { map: spawn.map, mobId: spawn.mobId, respawnAtMs, lastKilledAtMs: 0, lastMvp: null, watched: false }
  return { ...state, bosses: { ...state.bosses, [key]: timer } }
}

/** Advances in steps of `stepMs` up to `totalMs`, with the watch list given; the events of every step in order. */
function sliced(state: GameState, totalMs: number, stepMs: number, watch?: readonly string[]): { state: GameState; events: GameEvent[] } {
  const events: GameEvent[] = []
  for (let done = 0; done < totalMs; done += stepMs) {
    const step = advance(state, data, Math.min(stepMs, totalMs - done), watch)
    state = step.state
    for (const event of step.events) events.push(event)
  }
  return { state, events }
}

describe('huntBoss and cancelBossHunt (stage 6 Task 3)', () => {
  const start = knights(1)

  it('sends the party to the boss map by its route, remembering the map it farmed', () => {
    const sent = applyCommand(start, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false })
    expect(sent.error).toBeNull()
    const hunting = party(sent.state)
    expect(bossOrderOf(hunting)).toEqual({ key: PHREEONI_KEY, thenMap: 'prt_fild08', auto: false })
    expect(hunting.targetMap).toBe('moc_fild17')
    expect(hunting.activity.kind).toBe('travelling')
    if (hunting.activity.kind !== 'travelling') return
    expect(hunting.activity.route.at(-1)).toBe('moc_fild17')
    expect(hunting.activity.to).toBe('map')
    // Kafra teleports when the purse pays (routeForParty): never slower than walking the shortest route.
    expect(hunting.activity.arriveAtMs - start.clockMs).toBeLessThanOrEqual(travelMs(hunting.activity.route))
  })

  it('sent in a running fight, the party loses it (owner decision O2): all die, it wipes to town, no Kafra fee, the hunt stands', () => {
    let state = knights(2)
    for (let n = 0; n < 600 && party(state).encounter === null; n++) state = advance(state, data, 1_000).state
    expect(party(state).encounter).not.toBeNull()
    const sent = applyCommand(state, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false })
    expect(sent.error).toBeNull()
    expect(party(sent.state)).toMatchObject({ encounter: null, location: party(state).town, wipeStreak: party(state).wipeStreak + 1, targetMap: 'moc_fild17' })
    expect(party(sent.state).activity.kind).toBe('restocking')
    expect(bossOrderOf(party(sent.state))).toEqual({ key: PHREEONI_KEY, thenMap: 'prt_fild08', auto: false })
    expect(sent.state.characters.c1?.hp).toBe(0)
    expect(sent.state.characters.c2?.hp).toBe(0)
    expect(sent.state.account.zeny).toBe(state.account.zeny)
  })

  it('refuses an unknown party or boss, a bad auto flag, and a boss another party hunts', () => {
    const kinds = (state: GameState, command: Parameters<typeof applyCommand>[2]): string | undefined => applyCommand(state, data, command).error?.kind
    expect(kinds(start, { kind: 'huntBoss', partyId: 'p9', key: PHREEONI_KEY, auto: false })).toBe('unknownParty')
    expect(kinds(start, { kind: 'huntBoss', partyId: 'p1', key: 'abbey03:1873', auto: false })).toBe('unknownBoss')
    expect(kinds(start, { kind: 'huntBoss', partyId: 'p1', key: 'prt_fild08:1002', auto: false })).toBe('unknownBoss')
    expect(kinds(start, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: 'yes' as unknown as boolean })).toBe('invalidInput')
    const two = play(start, data, { kind: 'createParty', name: 'Second' }, { kind: 'createCharacter', name: 'Other', gender: 'Male', hair: { style: 1, color: 1 } }, { kind: 'assignToParty', characterId: 'c2', partyId: 'p2' }, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false })
    const second = Object.keys(two.parties).find((id) => id !== 'p1') as string
    const refused = applyCommand(two, data, { kind: 'huntBoss', partyId: second, key: PHREEONI_KEY, auto: false })
    expect(refused.error).toMatchObject({ kind: 'rule', rule: 'bossHunted' })
    expect(refused.state).toBe(two)
    expect(kinds(start, { kind: 'cancelBossHunt', partyId: 'p9' })).toBe('unknownParty')
    expect(applyCommand(start, data, { kind: 'cancelBossHunt', partyId: 'p1' }).error).toMatchObject({ kind: 'rule', rule: 'notHunting' })
  })

  it('refuses an empty party for huntBoss (F9), and the real party can still hunt', () => {
    const made = play(start, data, { kind: 'createParty', name: 'Empty' })
    const refused = applyCommand(made, data, { kind: 'huntBoss', partyId: 'p2', key: PHREEONI_KEY, auto: false })
    expect(refused.error).toMatchObject({ kind: 'rule', rule: 'emptyParty' })
    expect(refused.state).toBe(made)
    expect(applyCommand(made, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false }).error).toBeNull()
  })

  it('clears the boss order when the last member leaves the party (F9)', () => {
    const hunting = play(start, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false }, { kind: 'assignToParty', characterId: 'c1', partyId: null })
    expect(party(hunting).members).toEqual([])
    expect(bossOrderOf(party(hunting))).toBeNull()
    expect(party(hunting).targetMap).toBe('prt_fild08')
    expect(party(hunting).activity).toEqual({ kind: 'idle' })
  })

  it('cancelBossHunt on an empty party with an old order drops it without a free trip (F9/F10)', () => {
    const hunting = play(start, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false })
    const emptied = play(hunting, data, { kind: 'assignToParty', characterId: 'c1', partyId: null })
    // A save made before F9: the empty party still holds its order.
    const old = { ...emptied, parties: { ...emptied.parties, p1: { ...party(emptied), bossOrder: bossOrderOf(party(hunting)) } } }
    const cancelled = play(old, data, { kind: 'cancelBossHunt', partyId: 'p1' })
    expect(bossOrderOf(party(cancelled))).toBeNull()
    expect(party(cancelled).targetMap).toBe('prt_fild08')
    expect(party(cancelled).activity).toEqual({ kind: 'idle' })
  })

  it('an empty party may still be told to stop (setPartyMap to no map)', () => {
    const made = play(start, data, { kind: 'createParty', name: 'Empty' })
    expect(applyCommand(made, data, { kind: 'setPartyMap', partyId: 'p2', map: null }).error).toBeNull()
  })

  it('sent again for the same boss only changes auto; cancelBossHunt sends it back to the map it came from', () => {
    // Three minutes on its way, so that the way back is a route of its own.
    const sent = advance(play(start, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false }), data, 3 * MINUTE).state
    const again = play(sent, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: true })
    expect(party(again).activity).toEqual(party(sent).activity)
    expect(bossOrderOf(party(again))).toEqual({ key: PHREEONI_KEY, thenMap: 'prt_fild08', auto: true })
    const back = play(again, data, { kind: 'cancelBossHunt', partyId: 'p1' })
    expect(bossOrderOf(party(back))).toBeNull()
    expect(party(back).targetMap).toBe('prt_fild08')
    const activity = party(back).activity
    expect(activity.kind === 'travelling' && activity.route.at(-1)).toBe('prt_fild08')
  })

  it('setPartyMap away from the boss map drops the hunt', () => {
    const sent = play(start, data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: true })
    const moved = play(sent, data, { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    expect(bossOrderOf(party(moved))).toBeNull()
  })
})

describe('a boss hunt (stage 6 Task 3, design 6.8)', () => {
  it('arriving 30 minutes early: map monsters first, the boss at the first fight start after its respawn, then back', () => {
    let state = play(knights(3), data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false })
    const trip = party(state).activity
    if (trip.kind !== 'travelling') throw new Error('not travelling')
    const respawnAt = trip.arriveAtMs + 30 * MINUTE
    state = deadUntil(state, PHREEONI_KEY, respawnAt)
    const { state: after, events } = sliced(state, 3 * HOUR, 10 * MINUTE)

    const arrived = of(events, 'arrived').find((e) => e.map === 'moc_fild17')
    expect(arrived?.atMs).toBe(trip.arriveAtMs)
    expect(of(events, 'bossRespawned')[0]).toEqual({ kind: 'bossRespawned', atMs: respawnAt, key: PHREEONI_KEY })
    const onMap = of(events, 'encounterStart').filter((e) => e.map === 'moc_fild17')
    const bossFights = onMap.filter((e) => e.monsters.some((m) => m.mobId === PHREEONI))
    // Ordinary fights for the 30 minutes before the respawn, none of them with the boss.
    const before = onMap.filter((e) => e.atMs < respawnAt)
    expect(before.length).toBeGreaterThan(5)
    expect(before.some((e) => e.monsters.some((m) => m.mobId === PHREEONI))).toBe(false)
    // The boss at the first fight start at or after its respawn (the fight in progress at that moment ends first).
    expect(bossFights.length).toBe(1)
    const first = onMap.find((e) => e.atMs >= respawnAt)
    expect(bossFights[0]).toBe(first)
    expect(bossFights[0]?.monsters[0]?.mobId).toBe(PHREEONI)

    const defeated = of(events, 'bossDefeated')
    expect(defeated).toHaveLength(1)
    const mvp = of(events, 'mvp')
    expect(mvp).toHaveLength(1)
    expect(mvp[0]?.atMs).toBe(defeated[0]?.atMs)
    expect(mvp[0]?.exp).toBeGreaterThan(0)
    const timer = after.bosses[PHREEONI_KEY] as BossTimer
    expect(timer.lastKilledAtMs).toBe(defeated[0]?.atMs)
    expect(timer.lastMvp).toBe(mvp[0]?.characterId)
    // Back to the map it came from, the hunt done.
    const leaving = of(events, 'travelStarted').find((e) => e.atMs >= (defeated[0]?.atMs ?? Infinity))
    expect(leaving?.route.at(-1) === 'prt_fild08' || leaving?.to === 'town').toBe(true)
    expect(bossOrderOf(party(after))).toBeNull()
    expect(party(after).targetMap).toBe('prt_fild08')
    expect(of(events, 'arrived').some((e) => e.map === 'prt_fild08' && e.atMs > (defeated[0]?.atMs ?? Infinity))).toBe(true)
  })

  it('a boss alive on arrival is the first fight; it is fought at full HP every time', () => {
    const state = play(knights(3), data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: true })
    const { events } = sliced(state, 6 * HOUR, HOUR)
    const arrived = of(events, 'arrived').find((e) => e.map === 'moc_fild17')
    const first = of(events, 'encounterStart').find((e) => e.map === 'moc_fild17')
    expect(first?.monsters.map((m) => m.mobId)).toEqual([PHREEONI])
    expect(first?.atMs).toBeGreaterThanOrEqual(arrived?.atMs ?? Infinity)
    const kills = of(events, 'bossDefeated')
    expect(kills.length).toBe(3)
    const full = data.mob(PHREEONI)?.hp
    for (const start of of(events, 'encounterStart').filter((e) => e.monsters[0]?.mobId === PHREEONI)) {
      const hits = of(events, 'attack').filter((e) => e.atMs >= start.atMs && e.targetId === start.monsters[0]?.id)
      const dealt = hits.slice(0, hits.findIndex((e) => e.targetHp <= 0) + 1).reduce((sum, e) => sum + e.damage, 0)
      expect(dealt).toBeGreaterThanOrEqual(full ?? 0)
    }
  })

  it('a boss killed inside one long step comes back at the same moment as in short steps (respawn fed back)', () => {
    const state = play(knights(3), data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: true })
    const whole = advance(state, data, 5 * HOUR)
    const short = sliced(state, 5 * HOUR, 7 * MINUTE)
    expect(of(whole.events, 'bossRespawned')).toEqual(of(short.events, 'bossRespawned'))
    expect(of(whole.events, 'bossRespawned').length).toBeGreaterThanOrEqual(2)
    expect(whole.state).toEqual(short.state)
    expect(whole.events).toEqual(short.events)
  })

  it('unwatched: the same state however the time is cut, rates while it waits, the boss blow by blow', () => {
    const state = play(knights(3), data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: true })
    const whole = advance(state, data, 9 * HOUR, [])
    const short = sliced(state, 9 * HOUR, 25 * MINUTE, [])
    expect(whole.state).toEqual(short.state)
    expect(of(whole.events, 'bossDefeated')).toEqual(of(short.events, 'bossDefeated'))
    const kills = of(whole.events, 'bossDefeated')
    expect(kills.length).toBeGreaterThanOrEqual(3)
    // Between the kills it fought by rates (measured at least once), and the summary shows the kills and awards.
    expect(party(whole.state).background?.measures ?? 0).toBeGreaterThan(0)
    expect(of(whole.events, 'mvp')).toHaveLength(kills.length)
    const timer = whole.state.bosses[PHREEONI_KEY] as BossTimer
    expect(timer.lastKilledAtMs).toBe(kills.at(-1)?.atMs)
  })

  it('a party of dead members gets no MVP: the kill is reported and the timer runs', () => {
    const state = deepFreeze(knights(2, 'moc_fild17'))
    const draft = openDraft(state)
    const players = ['c1', 'c2'].map((id) => ({ ...playerFighter(state.characters[id] as never, state, data), hp: 0 }))
    const boss = monsterCombatant(data.mob(PHREEONI) as never, 'm1')
    const enc = startEncounter(players, [boss], 1_000, data)
    enc.boss = { key: PHREEONI_KEY, monsterId: 'm1' }
    enc.damageBy.m1 = { c1: 10_000, c2: 5_000 }
    const monster = enc.monsters[0] as (typeof enc.monsters)[number]
    monster.hp = 0
    const events: GameEvent[] = []
    let respawn: number | null = null
    const world = worldOver(draft, data, { bossKilled: (timer) => (respawn = timer.respawnAtMs) })
    world.killed?.({ enc, rng: createRng(1), data, atMs: 1_000, partyId: 'p1', events, world }, monster, [])
    expect(of(events, 'bossDefeated')).toHaveLength(1)
    expect(of(events, 'mvp')).toEqual([])
    const timer = draft.state.bosses[PHREEONI_KEY] as BossTimer
    expect(timer.lastMvp).toBeNull()
    expect(timer.lastKilledAtMs).toBe(1_000)
    expect(respawn).toBe(timer.respawnAtMs)
  })
})

describe('Review Focus 2: long absences with a boss hunt', () => {
  it('catchUp 80 hours with an auto hunt on a 2-hour boss: at most 40 kills, timers right at the end', () => {
    const state = play(knights(3), data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: true })
    const spawn = bossSpawns(data).get(PHREEONI_KEY)
    if (spawn === undefined) throw new Error('no Phreeoni spawn')
    const { state: after, events } = advance(state, data, 80 * HOUR, [])
    const kills = of(events, 'bossDefeated')
    expect(kills.length).toBeLessThanOrEqual(40)
    expect(kills.length).toBeGreaterThanOrEqual(30)
    // Never killed again before its timer allowed: each kill at or after the respawn rolled at the one before.
    const respawns = of(events, 'bossRespawned')
    for (let n = 1; n < kills.length; n++) {
      const gap = (kills[n]?.atMs ?? 0) - (kills[n - 1]?.atMs ?? 0)
      expect(gap).toBeGreaterThanOrEqual(spawn.respawnMs)
      expect(respawns[n - 1]?.atMs).toBeLessThanOrEqual(kills[n]?.atMs ?? 0)
    }
    const timer = after.bosses[PHREEONI_KEY] as BossTimer
    const last = kills.at(-1)?.atMs ?? -1
    expect(timer.lastKilledAtMs).toBe(last)
    if (timer.respawnAtMs === null) {
      expect(respawns.at(-1)?.atMs).toBeGreaterThan(last)
    } else {
      expect(timer.respawnAtMs).toBeGreaterThan(after.clockMs)
      expect(timer.respawnAtMs - last).toBeGreaterThanOrEqual(spawn.respawnMs)
      expect(timer.respawnAtMs - last).toBeLessThan(spawn.respawnMs + spawn.respawnVarianceMs)
    }
    // catchUp is this very call; stepped in uneven pieces it gives the same state, and the summary lists the respawns.
    const once = catchUp(state, data, 80 * HOUR)
    expect(once.state).toEqual(after)
    expect(once.summary.bossesUp).toEqual(respawns.map((e) => ({ key: e.key, atMs: e.atMs })))
    let run = startCatchUp(state, 80 * HOUR)
    while (run.doneMs < run.totalMs) run = stepCatchUp(run, data, 7 * HOUR + 13 * MINUTE)
    expect(run.state).toEqual(after)
  })

  it('with the boss too strong, the 3-wipes hold stops the party once', () => {
    let state = knights(2, 'prt_fild08', 1, real)
    state = play(state, real, { kind: 'huntBoss', partyId: 'p1', key: BAPHOMET_KEY, auto: true })
    const { state: after, events } = advance(state, real, 24 * HOUR, [])
    expect(of(events, 'bossDefeated')).toEqual([])
    expect(of(events, 'partyWiped')).toHaveLength(3)
    expect(of(events, 'partyHeld')).toHaveLength(1)
    expect(party(after).activity).toEqual({ kind: 'held', reason: 'wipes' })
    expect(after.bosses[BAPHOMET_KEY]).toBeUndefined()
    expect(bossOrderOf(party(after))?.key).toBe(BAPHOMET_KEY)
    // Held once: nothing more happens to it however long the player stays away.
    const nothingAfter = advance(after, real, 24 * HOUR, [])
    expect(of(nothingAfter.events, 'partyHeld')).toEqual([])
    expect(party(nothingAfter.state).activity).toEqual({ kind: 'held', reason: 'wipes' })
    // Watched, the same three attempts are seen blow by blow: each one a fresh fight against Baphomet, at full HP.
    const watched = advance(state, real, 24 * HOUR)
    const attempts = of(watched.events, 'encounterStart').filter((e) => e.map === 'prt_maze03')
    expect(attempts.map((e) => e.monsters[0]?.mobId)).toEqual([1039, 1039, 1039])
    expect(new Set(attempts.map((e) => e.monsters[0]?.id)).size).toBe(1)
    expect(of(watched.events, 'partyHeld').map((e) => e.atMs)).toEqual(of(events, 'partyHeld').map((e) => e.atMs))
  })
})

describe('bossUp alerts (stage 6 Task 3)', () => {
  it('a watched boss raises a bossUp alert at its respawn time; an unwatched one does not', () => {
    const state = deadUntil(knights(1), PHREEONI_KEY, 2 * HOUR)
    expect(predictAlerts(state, data).filter((alert) => alert.kind === 'bossUp')).toEqual([])
    const watched = play(state, data, { kind: 'watchBoss', key: PHREEONI_KEY, watched: true })
    expect(predictAlerts(watched, data).filter((alert) => alert.kind === 'bossUp')).toEqual([
      { partyId: null, kind: 'bossUp', key: PHREEONI_KEY, atMs: 2 * HOUR }
    ])
  })

  it('an auto hunt of a watched boss announces each respawn the horizon holds', () => {
    let state = play(knights(3), data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: true }, { kind: 'watchBoss', key: PHREEONI_KEY, watched: true })
    const ups = predictAlerts(state, data, 12 * HOUR).filter((alert) => alert.kind === 'bossUp')
    const respawns = of(advance(state, data, 12 * HOUR, []).events, 'bossRespawned')
    expect(ups.map((alert) => alert.atMs)).toEqual(respawns.map((e) => e.atMs))
    expect(ups.length).toBeGreaterThanOrEqual(4)
    state = play(state, data, { kind: 'watchBoss', key: PHREEONI_KEY, watched: false })
    expect(predictAlerts(state, data, 12 * HOUR).filter((alert) => alert.kind === 'bossUp')).toEqual([])
  })
})

describe('the save (stage 6 Task 3)', () => {
  it('a hunting party in its boss fight survives a save and load unchanged', () => {
    let state = play(knights(3, 'moc_fild17'), data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: true })
    for (let n = 0; n < 200 && party(state).encounter?.boss === undefined; n++) state = advance(state, data, 1_000).state
    expect(party(state).encounter?.boss).toEqual({ key: PHREEONI_KEY, monsterId: 'm1' })
    const loaded = parseSave(serializeSave(state))
    expect('state' in loaded && loaded.state).toEqual(state)
  })

  it('a damaged hunt or boss mark is named by the shape check', () => {
    const state = play(knights(1, 'moc_fild17'), data, { kind: 'huntBoss', partyId: 'p1', key: PHREEONI_KEY, auto: false })
    const broken = (change: (save: any) => void): string | null => {
      const copy: any = structuredClone(state)
      change(copy)
      return shapeProblem(copy)
    }
    expect(broken(() => {})).toBeNull()
    expect(broken((s) => (s.parties.p1.bossOrder = null))).toBeNull()
    expect(broken((s) => delete s.parties.p1.bossOrder)).toBeNull()
    expect(broken((s) => (s.parties.p1.bossOrder.key = 'eddga'))).toBe('parties.p1.bossOrder.key: expected a key of the form map:mobId')
    expect(broken((s) => (s.parties.p1.bossOrder.thenMap = 3))).toBe('parties.p1.bossOrder.thenMap: expected text or null')
    expect(broken((s) => (s.parties.p1.bossOrder.auto = 'no'))).toBe('parties.p1.bossOrder.auto: expected true or false')
    expect(broken((s) => (s.parties.p1.bossOrder = 5))).toBe('parties.p1.bossOrder: expected an object or null')
  })

  it('an old save without the field reads as no hunt and keeps working', () => {
    const state = knights(1)
    const old: any = structuredClone(state)
    delete old.parties.p1.bossOrder
    const loaded = parseSave(serializeSave(old))
    expect('state' in loaded && bossOrderOf(loaded.state.parties.p1 as Party)).toBeNull()
  })
})
