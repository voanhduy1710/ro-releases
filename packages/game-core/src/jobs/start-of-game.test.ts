import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import type { Command } from '../engine/command-types.ts'
import { applyCommand } from '../engine/commands.ts'
import { createNewGame } from '../engine/new-game.ts'
import { characterIn, debugGame, play } from '../engine/test-kit.ts'
import { routeToTown } from '../party/travel.ts'
import { packText } from '../save/pack.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { shapeProblem } from '../save/validate.ts'
import type { GameState } from '../state/types.ts'
import { hasMonsters } from '../world/crowding.ts'
import { hopsBetween, shortestRoute } from '../world/map-graph.ts'
import { isTown, towns } from '../world/town.ts'
import { TRAINING_GROUND } from '../world/training-ground.ts'
import { farmSpots, shopTowns } from './item-sources.ts'
import { jobChangeTable, REBIRTH_JOB } from './job-change-table.ts'
import { jobGuild, jobsWithGuild } from './job-guilds.ts'

const data = loadTestData()

/** Owner's start of the game (2026-11-30): a new character as the app makes it. */
const NEW: Command = { kind: 'createCharacter', name: 'Fresh', gender: 'Male', hair: { style: 1, color: 0 }, startingStats: { str: 9, agi: 9, vit: 1, int: 1, dex: 9, luk: 1 }, buildPlan: 'swordman', start: 'trainingGround' }

/** The same without `start`: the old start in Prontera. */
const OLD_START: Command = { kind: 'createCharacter', name: 'Fresh', gender: 'Male', hair: { style: 1, color: 0 }, buildPlan: 'swordman' }

function fresh(seed = 1): GameState {
  return play(createNewGame(seed), data, NEW)
}

function refusal(state: GameState, command: Command) {
  const result = applyCommand(state, data, command)
  expect(result.state).toBe(state)
  return result.error
}

describe('the Novice Training Grounds (point 3, 4, 5)', () => {
  it('holds the Pre-Renewal spawns of novice.txt:4278-4281, 4298 and the client has its art', () => {
    const spawns = data.spawnsOn(TRAINING_GROUND.map).map((spawn) => [spawn.mobId, spawn.count])
    // Poring, Drops, Lunatic, Chonchon 10 each, Fabre 5.
    expect(spawns.sort((a, b) => (a[0] as number) - (b[0] as number))).toEqual([[1002, 10], [1011, 10], [1063, 10], [1113, 10], [1184, 5]])
    expect(hasMonsters(data, TRAINING_GROUND.map)).toBe(true)
    expect(isTown(data, TRAINING_GROUND.map)).toBe(false)
  })

  it('can be left for every town but entered from none, as in RO', () => {
    for (const town of towns(data)) expect(shortestRoute(data, town, TRAINING_GROUND.map)).toBeNull()
    expect(shortestRoute(data, TRAINING_GROUND.map, 'izlude')).not.toBeNull()
    // Home is new_1-1 (start_point_pre, conf/char_athena.conf:116), two maps away each way.
    expect(routeToTown(data, TRAINING_GROUND.map, TRAINING_GROUND.home)).toEqual(['new_1-2', 'new_1-1'])
    expect(shortestRoute(data, TRAINING_GROUND.home, TRAINING_GROUND.map)).toEqual(['new_1-2', 'new_1-3'])
  })

  it('is where a new character starts, already farming, a Novice', () => {
    const state = fresh()
    const c1 = characterIn(state, 'c1')
    expect(c1.job).toBe('Novice')
    expect(state.parties.p1).toMatchObject({ targetMap: 'new_1-3', location: 'new_1-3', town: 'new_1-1', activity: { kind: 'fighting' } })
    // Without `start` the old start stands (tests, benches, the pinned self-test).
    const old = play(createNewGame(1), data, OLD_START)
    expect(old.parties.p1).toMatchObject({ targetMap: null, location: 'prontera', activity: { kind: 'idle' } })
    expect(refusal(createNewGame(1), { ...NEW, start: 'moon' } as unknown as Command)).toMatchObject({ kind: 'invalidInput', field: 'start' })
  })

  // Five seeds (2026-12-11): with the starting rules (sit below 70% HP, First Aid below 60%) the half hour is uneven
  // between seeds; seed 1 alone ends at base 2, job 1 (over 10 seeds: base 4.9, job 3.5 on average).
  it('is farmed by the same idle fight loop: a fresh Novice gains levels there (5 seeds)', () => {
    let jobLevels = 0
    for (let seed = 1; seed <= 5; seed++) {
      const after = advance(fresh(seed), data, 30 * 60_000).state
      const c1 = characterIn(after, 'c1')
      expect(c1.baseLevel).toBeGreaterThan(1)
      jobLevels += c1.jobLevel
      expect(Object.keys(after.account.storage.stacks).length).toBeGreaterThan(0)
      expect(['new_1-3', 'new_1-2', 'new_1-1']).toContain(after.parties.p1?.location)
    }
    expect(jobLevels / 5).toBeGreaterThan(2)
  })
})

describe('chooseJob (point 6)', () => {
  it('warps a Novice from the training grounds to Izlude for Swordman, free and at once', () => {
    const state = fresh()
    const chosen = play(state, data, { kind: 'chooseJob', characterId: 'c1', toJob: 'Swordman' })
    expect(characterIn(chosen, 'c1').jobGoal).toBe('Swordman')
    expect(chosen.parties.p1).toMatchObject({ targetMap: null, town: 'izlude', location: 'izlude', activity: { kind: 'restocking' } })
    expect(chosen.clockMs).toBe(state.clockMs)
    expect(chosen.account.zeny).toBe(state.account.zeny)
  })

  it.each([
    ['Swordman', 'izlude'],
    ['Mage', 'geffen'],
    ['Archer', 'payon'],
    ['Acolyte', 'prontera'],
    ['Merchant', 'alberta'],
    ['Thief', 'morocc']
  ])('sends a %s to-be to %s, the town the owner named', (job, town) => {
    expect(play(fresh(), data, { kind: 'chooseJob', characterId: 'c1', toJob: job }).parties.p1?.town).toBe(town)
  })

  it('has a guild town for every job a change leads to, a real town with a route to the NPC map', () => {
    const targets = new Set(jobChangeTable(data).map((row) => row.toJob))
    expect(new Set(jobsWithGuild())).toEqual(targets)
    for (const job of targets) {
      const guild = jobGuild(job, data)
      expect(guild, job).toBeDefined()
      expect(isTown(data, guild!.town), job).toBe(true)
      expect(data.map(guild!.npcMap), job).toBeDefined()
      expect(hopsBetween(data, guild!.town, guild!.npcMap), job).not.toBeNull()
    }
    expect(jobGuild(REBIRTH_JOB)?.town).toBe('yuno')
    expect(jobGuild('Novice')).toBeUndefined()
  })

  it('refuses a job the character cannot take, and keeps everything as it was', () => {
    const state = fresh()
    expect(refusal(state, { kind: 'chooseJob', characterId: 'c1', toJob: 'Knight' })).toMatchObject({ kind: 'rule', rule: 'wrongJob' })
    expect(refusal(state, { kind: 'chooseJob', characterId: 'c1', toJob: 'Bogus' })).toMatchObject({ kind: 'unknownJob' })
    expect(refusal(state, { kind: 'chooseJob', characterId: 'c9', toJob: 'Mage' })).toMatchObject({ kind: 'unknownCharacter' })
    const archer = play(debugGame(), data, { ...OLD_START, gender: 'Female' }, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 50, jobLevel: 40, job: 'Archer' })
    expect(refusal(archer, { kind: 'chooseJob', characterId: 'c1', toJob: 'Bard' })).toMatchObject({ kind: 'rule', rule: 'wrongGender' })
    expect(play(archer, data, { kind: 'chooseJob', characterId: 'c1', toJob: 'Dancer' }).parties.p1?.town).toBe('comodo')
  })

  it('forgets the choice with null, without moving anyone', () => {
    const chosen = play(fresh(), data, { kind: 'chooseJob', characterId: 'c1', toJob: 'Mage' })
    const cleared = play(chosen, data, { kind: 'chooseJob', characterId: 'c1', toJob: null })
    expect(characterIn(cleared, 'c1').jobGoal).toBeNull()
    expect(cleared.parties.p1).toEqual(chosen.parties.p1)
    expect(applyCommand(cleared, data, { kind: 'chooseJob', characterId: 'c1', toJob: null }).state).toBe(cleared)
  })

  it('takes the training drops, leaves the party, and clears the goal when the job change completes', () => {
    let state = play(debugGame(), data, NEW, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 12, jobLevel: 10 })
    for (let at = 0; at < 9; at++) state = play(state, data, { kind: 'learnSkill', characterId: 'c1', skillId: 1 })
    state = play(state, data, { kind: 'chooseJob', characterId: 'c1', toJob: 'Swordman' })
    const row = jobChangeTable(data).find((candidate) => candidate.toJob === 'Swordman')
    for (const item of row!.items) state = play(state, data, { kind: 'debugGiveItem', itemId: item.itemId, amount: item.amount })
    state = play(state, data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Swordman' })
    expect(state.characters.c1?.partyId).toBeNull()
    for (const item of row!.items) expect(state.account.storage.stacks[item.itemId] ?? 0).toBe(0)
    expect(refusal(state, { kind: 'chooseJob', characterId: 'c1', toJob: 'Mage' })).toMatchObject({ kind: 'alreadyChanging' })
    state = advance(state, data, row!.waitMs + 1).state
    const done = characterIn(state, 'c1')
    expect(done.job).toBe('Swordman')
    expect(done.jobGoal).toBeNull()
  })
})

describe('reference items only (point 7)', () => {
  it('asks the four owner-selected lists of 20 simple items, all dropped by the actual training spawns', () => {
    const changed = ['Swordman', 'Acolyte', 'Priest', 'Assassin']
    const drops = new Set(data.spawnsOn(TRAINING_GROUND.map).flatMap((spawn) => data.mob(spawn.mobId)?.drops.filter((drop) => drop.rate > 0).map((drop) => drop.itemId) ?? []))
    for (const row of jobChangeTable(data)) {
      expect(row.source, row.toJob).toBe(changed.includes(row.toJob) ? 'chosen' : 'reference')
      if (!changed.includes(row.toJob)) continue
      expect(row.items.length).toBeGreaterThanOrEqual(2)
      expect(row.items.length).toBeLessThanOrEqual(3)
      for (const item of row.items) {
        expect(item.amount).toBe(20)
        expect(drops.has(item.itemId)).toBe(true)
      }
    }
  })

  it('says where to farm a hand-in item, best chance per monster first, only maps the party can reach', () => {
    const jellopy = data.itemByName('Jellopy')!.id
    const everywhere = farmSpots(data, jellopy, undefined, 400)
    expect(farmSpots(data, jellopy, TRAINING_GROUND.map)[0]?.map).toBe(TRAINING_GROUND.map)
    expect(everywhere.length).toBeGreaterThan(3)
    for (let at = 1; at < everywhere.length; at++) expect(everywhere[at - 1]!.perTenThousand).toBeGreaterThanOrEqual(everywhere[at]!.perTenThousand)
    for (const spot of everywhere) expect(Number.isInteger(spot.perTenThousand)).toBe(true)
    // Training grounds are left behind: from Izlude they are never offered.
    expect(farmSpots(data, jellopy, 'izlude', 400).some((spot) => spot.map === TRAINING_GROUND.map)).toBe(false)
    // Barren Trunk for Archer (archer.txt:139) drops from Willow.
    const trunk = farmSpots(data, data.itemByName('Tree_Of_Archer_3')!.id, 'payon')
    expect(trunk.length).toBeGreaterThan(0)
    expect(trunk[0]!.mobs.some((mob) => data.mob(mob.mobId)?.aegisName === 'WILOW')).toBe(true)
    expect(shopTowns(data, data.itemByName('Red_Potion')!.id)).toContain('prontera')
  })
})

describe('sendPartyToTown: the city list (point 8)', () => {
  it('walks a party from town to Geffen by the travel rules, where it stays', () => {
    const state = play(createNewGame(1), data, OLD_START)
    const sent = play(state, data, { kind: 'sendPartyToTown', partyId: 'p1', town: 'geffen' })
    const party = sent.parties.p1!
    expect(party).toMatchObject({ targetMap: null, town: 'geffen', activity: { kind: 'travelling', to: 'town' } })
    const route = party.activity.kind === 'travelling' ? party.activity.route : []
    expect(route.at(-1)).toBe('geffen')
    const arrived = advance(sent, data, route.length * 120_000 + 60_000).state
    expect(arrived.parties.p1).toMatchObject({ location: 'geffen', town: 'geffen', targetMap: null })
    expect(['idle', 'restocking']).toContain(arrived.parties.p1?.activity.kind)
    // Same town again: nothing changes.
    expect(applyCommand(arrived, data, { kind: 'sendPartyToTown', partyId: 'p1', town: 'geffen' }).state).toBe(arrived)
  })

  it('takes Kafra teleports when the purse pays, as setPartyMap does', () => {
    let state = play(debugGame(), data, OLD_START, { kind: 'debugGiveZeny', amount: 100_000 })
    state = play(state, data, { kind: 'sendPartyToTown', partyId: 'p1', town: 'geffen' })
    const party = state.parties.p1!
    expect(party.activity.kind === 'travelling' && party.activity.route).toEqual(['geffen'])
    expect(state.account.zeny).toBeLessThan(100_000)
  })

  it('refuses non-towns, unknown destinations and city travel from the training grounds', () => {
    const state = fresh()
    expect(refusal(state, { kind: 'sendPartyToTown', partyId: 'p1', town: 'prt_fild08' })).toMatchObject({ kind: 'rule', rule: 'notATown' })
    expect(refusal(state, { kind: 'sendPartyToTown', partyId: 'p1', town: 'louyang' })).toMatchObject({ kind: 'rule', rule: 'townOnly' })
    expect(refusal(state, { kind: 'sendPartyToTown', partyId: 'p9', town: 'geffen' })).toMatchObject({ kind: 'unknownParty' })
    expect(refusal(state, { kind: 'sendPartyToTown', partyId: 'p1', town: 'nowhere' })).toMatchObject({ kind: 'unknownMap' })
  })
})

describe('save v4 (jobGoal)', () => {
  const load = (save: unknown): GameState => {
    const loaded = parseSave(packText(JSON.stringify(save)))
    if ('error' in loaded) throw new Error(`${loaded.error}: ${loaded.detail}`)
    return loaded.state
  }

  it('keeps a chosen job through a save and loads saves without one', () => {
    const chosen = play(fresh(), data, { kind: 'chooseJob', characterId: 'c1', toJob: 'Mage' })
    const loaded = parseSave(serializeSave(chosen))
    expect('error' in loaded).toBe(false)
    if (!('error' in loaded)) expect(loaded.state.characters.c1?.jobGoal).toBe('Mage')
    // A character saved before the field: no goal, still loads and plays.
    const old = JSON.parse(JSON.stringify(play(createNewGame(2), data, OLD_START)))
    delete old.characters.c1.jobGoal
    const back = load(old)
    expect(back.characters.c1?.jobGoal ?? null).toBeNull()
    expect(advance(back, data, 60_000).state.clockMs).toBe(60_000)
  })

  it('refuses a goal that is not text', () => {
    const save = JSON.parse(JSON.stringify(fresh()))
    save.characters.c1.jobGoal = 7
    expect(shapeProblem(save)).toBe('characters.c1.jobGoal: expected text or null')
  })
})
