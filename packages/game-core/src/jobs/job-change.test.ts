import { describe, expect, it } from 'vitest'
import type { Job, Mob } from '@ro-idle/game-data'
import { loadDataFile } from '@ro-idle/game-data/node'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { addCharacter, characterIn, debugGame, play, skillId } from '../engine/test-kit.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { normalizeJobChanges } from '../save/normalize-job-change.ts'
import { SKILL } from '../skills/ids.ts'
import type { Character, GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { shortestRoute } from '../world/map-graph.ts'
import { jobChangeRow, jobChangeTable } from './job-change-table.ts'
import { jobChangeOptions } from './job-change.ts'

const data = loadTestData()
const HOUR = 3_600_000

/** Character c1 in `job` at these levels with every skill point spent, as the build plan leaves it. */
function ready(job: string, baseLevel: number, jobLevel: number, gender: Character['gender'] = 'Male', changes: Partial<Character> = {}): GameState {
  let state = debugGame()
  if (gender === 'Male') state = addCharacter(state, data, { job, baseLevel, jobLevel }).state
  else {
    state = play(state, data,
      { kind: 'createCharacter', name: 'Tester', gender, hair: { style: 1, color: 1 } },
      { kind: 'debugSetLevel', characterId: 'c1', baseLevel, jobLevel, job })
  }
  const c1 = characterIn(state, 'c1')
  return { ...state, characters: { ...state.characters, c1: { ...c1, skillPoints: 0, ...changes } } }
}
const give = (state: GameState, ...pairs: [number, number][]): GameState =>
  play(state, data, ...pairs.map(([itemId, amount]) => ({ kind: 'debugGiveItem' as const, itemId, amount })))
const zeny = (state: GameState, amount: number): GameState => play(state, data, { kind: 'debugGiveZeny', amount })
const start = (state: GameState, toJob: string) => applyCommand(state, data, { kind: 'startJobChange', characterId: 'c1', toJob })
const run = (state: GameState, ms: number): GameState => advance(state, data, ms).state
const KNIGHT_ITEMS: [number, number][] = [[1040, 5], [7006, 5], [931, 5], [1057, 5], [903, 5], [1028, 5]]
const jobs = loadDataFile('jobs.json') as Job[]

describe('job change table', () => {
  it('has 39 rows, one per 1st, 2nd and transcendent job plus Rebirth, and no expanded job', () => {
    expect(jobChangeTable).toHaveLength(39)
    const wanted = jobs.filter((job) => job.stage === 'first' || job.stage === 'second').map((job) => job.name)
    expect(new Set(jobChangeTable.map((row) => row.toJob))).toEqual(new Set([...wanted, 'Novice_High']))
    for (const row of jobChangeTable) {
      expect(data.job(row.toJob), row.toJob).toBeDefined()
      expect(row.note.length, row.toJob).toBeGreaterThan(0)
    }
  })

  it('asks only for items that exist and can be had: a monster on a reachable map drops it, or a shop sells it', () => {
    // Task 15 (other branch) adds the supply shop that sells these two; until it lands no imported shop does.
    const TASK_15_SUPPLY_SHOP = new Set([523 /* Holy Water */, 7134 /* Medicine Bowl */])
    const sold = new Set(data.shops().flatMap((shop) => shop.items.map((item) => item.itemId)))
    const dropped = new Set<number>()
    for (const map of data.maps()) {
      if (map.name !== 'prontera' && shortestRoute(data, 'prontera', map.name) === null) continue
      for (const spawn of data.spawnsOn(map.name)) for (const drop of (data.mob(spawn.mobId) as Mob | undefined)?.drops ?? []) dropped.add(drop.itemId)
    }
    const offenders: string[] = []
    for (const row of jobChangeTable) {
      for (const { itemId } of row.items) {
        const item = data.item(itemId)
        if (item === undefined) offenders.push(`${row.toJob}: no item ${itemId}`)
        else if (!sold.has(itemId) && !dropped.has(itemId) && !TASK_15_SUPPLY_SHOP.has(itemId)) offenders.push(`${row.toJob}: ${item.name} (${itemId})`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('reaches the Thief Mushroom map: the Thief guide warps there (thief.txt:493), so no edge is added', () => {
    expect(shortestRoute(data, 'prontera', 'job_thief1')).not.toBeNull()
    expect(data.spawnsOn('job_thief1').some((spawn) => spawn.mobId === 1182)).toBe(true)
  })
})

describe('startJobChange', () => {
  it('refuses Knight with 4 of the 6 item kinds (missingItems) and takes nothing', () => {
    const state = give(ready('Swordman', 60, 40), ...KNIGHT_ITEMS.slice(0, 4))
    const result = start(state, 'Knight')
    expect(result.error).toMatchObject({ kind: 'rule', rule: 'missingItems' })
    expect(result.state).toBe(state)
  })

  it('takes the items, leaves the party, and makes a Knight 4 hours of game time later', () => {
    // Every point of Novice and Swordman spent (player_skillup_limit), so the Knight tree opens.
    const spent = Object.fromEntries(['NV_BASIC', 'SM_SWORD', 'SM_TWOHAND', 'SM_RECOVERY', 'SM_BASH', 'SM_PROVOKE'].map((name) => [skillId(data, name), name === 'NV_BASIC' ? 9 : 10]))
    const before = give(ready('Swordman', 60, 40, 'Male', { skills: spent }), ...KNIGHT_ITEMS)
    const result = start(before, 'Knight')
    expect(result.error).toBeNull()
    const started = result.state
    expect(result.events).toEqual([{ kind: 'jobChangeStarted', atMs: before.clockMs, characterId: 'c1', job: 'Knight', readyAtMs: before.clockMs + 14_400_000 }])
    for (const [itemId] of KNIGHT_ITEMS) expect(started.account.storage.stacks[itemId]).toBeUndefined()
    const waiting = characterIn(started, 'c1')
    expect(waiting.jobChange).toEqual({ toJob: 'Knight', readyAtMs: before.clockMs + 14_400_000 })
    expect(waiting.partyId).toBeNull()
    expect(started.parties.p1).toBeUndefined()
    expect(start(started, 'Knight').error).toMatchObject({ rule: 'alreadyChanging' })

    expect(characterIn(run(started, 14_400_000 - 1), 'c1').job).toBe('Swordman')
    const done = advance(started, data, 14_400_000)
    expect(done.events).toContainEqual({ kind: 'jobChanged', atMs: before.clockMs + 14_400_000, characterId: 'c1', job: 'Knight' })
    const knight = characterIn(done.state, 'c1')
    expect(knight).toMatchObject({ job: 'Knight', jobLevel: 1, jobExp: 0, jobChange: null, partyId: 'p2' })
    expect(done.state.parties.p2).toMatchObject({ members: ['c1'], targetMap: null, town: tuning.startingTown, activity: { kind: 'idle' } })
    // Knight's tree is open: with a point it learns Spear Mastery.
    const withPoint = { ...done.state, characters: { c1: { ...knight, skillPoints: 1 } } }
    const learned = play(withPoint, data, { kind: 'learnSkill', characterId: 'c1', skillId: skillId(data, 'KN_SPEARMASTERY') })
    expect(characterIn(learned, 'c1').skills[skillId(data, 'KN_SPEARMASTERY')]).toBe(1)
  })

  it('refuses unspent skill points, a low job level, the wrong job, and the stand-in changeJob', () => {
    const swordman = give(ready('Swordman', 60, 40), ...KNIGHT_ITEMS)
    expect(start({ ...swordman, characters: { c1: { ...characterIn(swordman, 'c1'), skillPoints: 1 } } }, 'Knight').error).toMatchObject({ rule: 'unspentSkillPoints' })
    expect(start(give(ready('Swordman', 60, 39), ...KNIGHT_ITEMS), 'Knight').error).toMatchObject({ rule: 'jobLevelTooLow' })
    expect(start(swordman, 'Wizard').error).toMatchObject({ rule: 'wrongJob' })
    expect(start(swordman, 'Novice_High').error).toMatchObject({ rule: 'useRebirth' })
    expect(start(swordman, 'Wizzard').error?.kind).toBe('unknownJob')
    expect(applyCommand(swordman, data, { kind: 'changeJob', characterId: 'c1', job: 'Knight' }).error).toMatchObject({ rule: 'useStartJobChange' })
  })

  it('charges the fee: Merchant needs 1,000 zeny (merchant.txt:329)', () => {
    const novice = ready('Novice', 10, 10, 'Male', { skills: { [SKILL.NV_BASIC]: 9, [SKILL.NV_FIRSTAID]: 1 } })
    const poor = { ...novice, account: { ...novice.account, zeny: 999 } }
    expect(start(poor, 'Merchant').error).toMatchObject({ kind: 'notEnoughZeny', need: 1000, have: 999 })
    const paid = start({ ...novice, account: { ...novice.account, zeny: 1000 } }, 'Merchant')
    expect(paid.state.account.zeny).toBe(0)
    expect(characterIn(paid.state, 'c1').jobChange?.readyAtMs).toBe(novice.clockMs + HOUR)
  })

  it('does not let a female Archer start Bard, and offers her Hunter and Dancer', () => {
    const archer = give(ready('Archer', 60, 45, 'Female'), [703, 1], [1019, 60])
    expect(jobChangeOptions(characterIn(archer, 'c1'), data)).toEqual(['Hunter', 'Dancer'])
    expect(start(archer, 'Bard').error).toMatchObject({ kind: 'rule', rule: 'wrongGender' })
  })

  it('offers a Novice the six 1st jobs and gives an Archer Charge Arrow free (questSkillsFree)', () => {
    const novice = give(ready('Novice', 10, 10, 'Male', { skills: { [SKILL.NV_BASIC]: 9, [SKILL.NV_FIRSTAID]: 1 } }), [1068, 13])
    expect(jobChangeOptions(characterIn(novice, 'c1'), data)).toEqual(['Swordman', 'Mage', 'Archer', 'Acolyte', 'Merchant', 'Thief'])
    expect(start({ ...novice, characters: { c1: { ...characterIn(novice, 'c1'), skills: { [SKILL.NV_BASIC]: 8 } } } }, 'Archer').error).toMatchObject({ rule: 'basicSkillTooLow' })
    const archer = characterIn(run(start(novice, 'Archer').state, HOUR), 'c1')
    expect(archer.job).toBe('Archer')
    expect(archer.skills[skillId(data, 'AC_CHARGEARROW')]).toBe(1)
    // Arrow Crafting has no fight handler but is granted for unlockArrow (archer_skills.txt:54).
    expect(skillId(data, 'AC_MAKINGARROW')).toBe(147)
    expect(archer.skills[147]).toBe(1)
    // Hunter brings Phantasmic Arrow (hunter_skills.txt:88).
    const hunterReady = give(ready('Archer', 60, 40), [7030, 5], [1019, 5], [509, 3])
    const hunter = characterIn(run(start(hunterReady, 'Hunter').state, 4 * HOUR), 'c1')
    expect(hunter.skills[skillId(data, 'HT_PHANTASMIC')]).toBe(1)
  })
})

describe('rebirth', () => {
  const knight = (baseLevel: number): GameState =>
    zeny(ready('Knight', baseLevel, 50, 'Male', { skills: { [SKILL.NV_BASIC]: 9, [SKILL.NV_FIRSTAID]: 1, [skillId(data, 'KN_SPEARMASTERY')]: 10 } }), 1_285_000)

  it('is refused at base level 98', () => {
    expect(applyCommand(knight(98), data, { kind: 'rebirth', characterId: 'c1' }).error).toMatchObject({ kind: 'rule', rule: 'levelTooLow' })
  })

  it('at 99 / 50 with 1,285,000 zeny makes a High Novice after 28,800,000 ms, then Lord Knight is the only path', () => {
    const before = knight(99)
    const started = play(before, data, { kind: 'rebirth', characterId: 'c1' })
    expect(started.account.zeny).toBe(0)
    expect(characterIn(run(started, 28_800_000 - 1), 'c1').job).toBe('Knight')
    const reborn = characterIn(run(started, 28_800_000), 'c1')
    expect(reborn).toMatchObject({ job: 'Novice_High', baseLevel: 1, jobLevel: 1, statPoints: 100, skillPoints: 0, advancedJob: 'Lord_Knight', equipment: {}, ammo: null })
    expect(reborn.stats).toEqual({ str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 })
    expect(reborn.skills).toEqual({ [SKILL.NV_FIRSTAID]: 1 })
    expect(reborn.buildPlan).toEqual(characterIn(before, 'c1').buildPlan)
    expect(jobChangeOptions(reborn, data)).toEqual(['Swordman_High'])

    // High Novice 10 → High Swordman at once (no items, no wait); job 40 → Lord Knight, Paladin refused.
    const highNovice = { ...run(started, 28_800_000) }
    const at10 = { ...highNovice, characters: { ...highNovice.characters, c1: { ...reborn, jobLevel: 10, skills: { ...reborn.skills, [SKILL.NV_BASIC]: 9 } } } }
    expect(start(at10, 'Mage_High').error).toMatchObject({ rule: 'wrongJob' })
    const high = start(at10, 'Swordman_High')
    expect(high.events?.map((event) => event.kind)).toEqual(['jobChangeStarted', 'jobChanged'])
    const swordman = characterIn(high.state, 'c1')
    expect(swordman.job).toBe('Swordman_High')
    const at40 = { ...high.state, characters: { ...high.state.characters, c1: { ...swordman, jobLevel: 40 } } }
    expect(jobChangeOptions(characterIn(at40, 'c1'), data)).toEqual(['Lord_Knight'])
    expect(start(at40, 'Paladin').error).toMatchObject({ rule: 'wrongJob' })
    expect(characterIn(play(at40, data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Lord_Knight' }), 'c1').job).toBe('Lord_Knight')
  })
})

describe('Review Focus 3: a waiting job change survives the save and finishes during catch-up', () => {
  it('start, serializeSave, parseSave, catch up 5 hours in one-minute slices: changed', () => {
    const started = play(give(ready('Swordman', 60, 40), ...KNIGHT_ITEMS), data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' })
    const loaded = parseSave(serializeSave(started))
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(characterIn(loaded.state, 'c1').jobChange).toEqual(characterIn(started, 'c1').jobChange)
    let state = loaded.state
    for (let done = 0; done < 5 * HOUR; done += 60_000) state = advance(state, data, 60_000, undefined, { collectEvents: false }).state
    expect(characterIn(state, 'c1')).toMatchObject({ job: 'Knight', jobLevel: 1, jobChange: null })
    expect(state).toEqual(advance(loaded.state, data, 5 * HOUR).state)
  })
})

describe('normalizeJobChanges', () => {
  it('takes a waiting character out of a party that is not fighting, rounds the time up, and is idempotent', () => {
    const base = ready('Swordman', 60, 40)
    const raw = JSON.parse(JSON.stringify({ ...base, characters: { c1: { ...characterIn(base, 'c1'), jobChange: { toJob: 'Knight', readyAtMs: 10.5 } } } }))
    const once = normalizeJobChanges(raw) as GameState
    expect(characterIn(once, 'c1')).toMatchObject({ partyId: null, jobChange: { toJob: 'Knight', readyAtMs: 11 } })
    expect(once.parties.p1).toBeUndefined()
    expect(normalizeJobChanges(once)).toBe(once)
    expect(normalizeJobChanges(base)).toBe(base)
  })

  it('rejects a malformed jobChange in a save', () => {
    const base = ready('Swordman', 60, 40)
    const bad = { ...base, characters: { c1: { ...characterIn(base, 'c1'), partyId: null, jobChange: { toJob: 'Knight', readyAtMs: 'soon' } } } }
    const text = serializeSave(bad as unknown as GameState)
    expect(parseSave(text)).toMatchObject({ error: 'invalid' })
    expect(jobChangeRow('Knight')?.waitMs).toBe(tuning.jobChangeWaitMs.second)
  })
})
