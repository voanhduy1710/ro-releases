import { describe, expect, it } from 'vitest'
import type { Job, Mob } from '@ro-idle/game-data'
import { loadDataFile } from '@ro-idle/game-data/node'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import { addCharacter, characterIn, debugGame, farmAt, KNIGHT, play, skillId } from '../engine/test-kit.ts'
import { detachWaitingCharacters } from '../engine/command-job.ts'
import type { GameData } from '../data/game-data.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { normalizeJobChanges } from '../save/normalize-job-change.ts'
import { SUPPLY_SHOP } from '../shop/supply-shop.ts'
import { SKILL } from '../skills/ids.ts'
import type { Character, Encounter, GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { shortestRoute } from '../world/map-graph.ts'
import { jobChangeRow, jobChangeTable } from './job-change-table.ts'
import { advancedJobOf, jobChangeOptions, withQuestSkills } from './job-change.ts'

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
    // The supply shop (Task 15) counts: it sells Holy Water and Medicine Bowl, which no imported shop does.
    const sold = new Set([...data.shops(), SUPPLY_SHOP].flatMap((shop) => shop.items.map((item) => item.itemId)))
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
        else if (!sold.has(itemId) && !dropped.has(itemId)) offenders.push(`${row.toJob}: ${item.name} (${itemId})`)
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
    // pc.cpp:9264-9266: First Aid and Play Dead.
    expect(reborn.skills).toEqual({ [SKILL.NV_FIRSTAID]: 1, [skillId(data, 'NV_TRICKDEAD')]: 1 })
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

/**
 * c1, a Swordman 60/40 with every point spent, and c2, a strong Knight, in party p1 on prt_fild08 with a fight under
 * way; `hpInFight` is c1's HP inside that fight.
 */
function pairInFight(): { state: GameState; hpInFight: number } {
  let state = addCharacter(ready('Swordman', 60, 40), data, KNIGHT).state
  const { p2: _gone, ...parties } = state.parties
  state = {
    ...state,
    parties: { ...parties, p1: { ...state.parties.p1!, members: ['c1', 'c2'] } },
    characters: { ...state.characters, c2: { ...characterIn(state, 'c2'), partyId: 'p1' } }
  }
  state = farmAt(state, data, 'prt_fild08')
  for (let n = 0; n < 600 && state.parties.p1!.encounter === null; n++) state = advance(state, data, 1000).state
  const encounter = state.parties.p1!.encounter
  if (encounter === null) throw new Error('no fight started')
  return { state, hpInFight: encounter.players.find((fighter) => fighter.id === 'c1')!.hp }
}

describe('review additions', () => {
  it('hands in a piece nobody wears, plain before refined or carded', () => {
    let state = give(zeny(ready('Archer', 60, 40, 'Female'), 10_000), [938, 20], [909, 3], [501, 5], [2403, 1])
    const shoes = (s: GameState): string[] => Object.keys(s.account.storage.pieces).filter((id) => s.account.storage.pieces[id]!.itemId === 2403)
    const [worn] = shoes(state)
    state = play(state, data,
      { kind: 'equip', characterId: 'c1', pieceId: worn! },
      { kind: 'debugGiveItem', itemId: 2403, refine: 4 },
      { kind: 'debugGiveItem', itemId: 2403, cards: [4001] })
    const [, refined, carded] = shoes(state)
    // No plain spare: the worn pair stays, the refined one (lower id) goes, the carded one stays.
    const noPlain = start(state, 'Dancer')
    expect(noPlain.error).toBeNull()
    expect(shoes(noPlain.state)).toEqual([worn, carded])
    // With a plain spare, it goes and both fancy pairs stay.
    const withPlain = play(state, data, { kind: 'debugGiveItem', itemId: 2403 })
    const spare = shoes(withPlain).at(-1)
    const after = start(withPlain, 'Dancer')
    expect(after.error).toBeNull()
    expect(shoes(after.state)).toEqual([worn, refined, carded])
    expect(after.state.account.storage.pieces[spare!]).toBeUndefined()
    // With only the worn pair, it is refused and nothing is taken.
    const onlyWorn = give(zeny(ready('Archer', 60, 40, 'Female'), 10_000), [938, 20], [909, 3], [501, 5], [2403, 1])
    const wearing = play(onlyWorn, data, { kind: 'equip', characterId: 'c1', pieceId: shoes(onlyWorn)[0]! })
    expect(start(wearing, 'Dancer')).toMatchObject({ error: { rule: 'missingItems' } })
    expect(start(wearing, 'Dancer').state).toBe(wearing)
  })

  it('reborn with gear, carried items and ammunition: stacks back to storage, pieces stay in storage', () => {
    let state = addCharacter(debugGame(), data, { job: 'Hunter', baseLevel: 99, jobLevel: 50, gear: ['Bow'], carried: { Red_Potion: 5 }, ammo: 'Arrow' }).state
    state = zeny({ ...state, characters: { c1: { ...characterIn(state, 'c1'), skillPoints: 0 } } }, 1_285_000)
    const hunter = characterIn(state, 'c1')
    const bow = hunter.equipment.rightHand!
    expect([hunter.carried[501], hunter.ammo]).toEqual([5, 1750])
    const stored = state.account.storage.stacks[501] ?? 0
    const reborn = run(play(state, data, { kind: 'rebirth', characterId: 'c1' }), tuning.jobChangeWaitMs.rebirth)
    expect(characterIn(reborn, 'c1')).toMatchObject({ job: 'Novice_High', equipment: {}, carried: {}, ammo: null, advancedJob: 'Sniper' })
    expect(reborn.account.storage.stacks[501]).toBe(stored + 5)
    expect(reborn.account.storage.pieces[bow]).toBeDefined()
  })

  it('leaves a party of two in a fight: the fight is given up, the other member looks for the next one', () => {
    const { state, hpInFight } = pairInFight()
    const result = start(give(state, ...KNIGHT_ITEMS), 'Knight')
    expect(result.error).toBeNull()
    expect(characterIn(result.state, 'c1')).toMatchObject({ partyId: null, hp: hpInFight })
    expect(result.state.parties.p1).toMatchObject({ members: ['c2'], encounter: null, activity: { kind: 'fighting', nextEncounterAtMs: state.clockMs } })
  })

  it('refuses an instant change during a fight (inFight) and takes nothing', () => {
    const base = ready('Novice_High', 10, 10, 'Male', { advancedJob: 'Lord_Knight', skills: { [SKILL.NV_BASIC]: 9 } })
    const fighting = { ...base, parties: { p1: { ...base.parties.p1!, encounter: {} as Encounter } } }
    const result = start(fighting, 'Swordman_High')
    expect(result.error).toMatchObject({ kind: 'rule', rule: 'inFight' })
    expect(result.state).toBe(fighting)
    expect(start(base, 'Swordman_High').error).toBeNull()
  })

  it('keeps each transcendent path to its own job: Clown or Gypsy, Creator or Whitesmith', () => {
    expect(jobChangeOptions(characterIn(ready('Archer_High', 80, 40, 'Male', { advancedJob: 'Clown' }), 'c1'), data)).toEqual(['Clown'])
    expect(jobChangeOptions(characterIn(ready('Archer_High', 80, 40, 'Female', { advancedJob: 'Gypsy' }), 'c1'), data)).toEqual(['Gypsy'])
    expect(start(ready('Archer_High', 80, 40, 'Male', { advancedJob: 'Clown' }), 'Gypsy').error).toMatchObject({ rule: 'wrongJob' })
    const creator = ready('Merchant_High', 80, 40, 'Male', { advancedJob: 'Creator' })
    expect(jobChangeOptions(characterIn(creator, 'c1'), data)).toEqual(['Creator'])
    expect(start(creator, 'Whitesmith').error).toMatchObject({ rule: 'wrongJob' })
    expect(jobChangeOptions(characterIn(ready('Novice_High', 1, 10, 'Male', { advancedJob: 'Creator' }), 'c1'), data)).toEqual(['Merchant_High'])
    expect([advancedJobOf('Alchemist', data), advancedJobOf('Bard', data), advancedJobOf('Dancer', data), advancedJobOf('Blacksmith', data)])
      .toEqual(['Creator', 'Clown', 'Gypsy', 'Whitesmith'])
  })

  it('takes nothing when refused for zeny or base level', () => {
    const novice = ready('Novice', 10, 10, 'Male', { skills: { [SKILL.NV_BASIC]: 9 } })
    const poor = { ...novice, account: { ...novice.account, zeny: 999 } }
    expect(start(poor, 'Merchant').state).toBe(poor)
    const low = zeny(ready('Knight', 98, 50), 1_285_000)
    expect(applyCommand(low, data, { kind: 'rebirth', characterId: 'c1' }).state).toBe(low)
  })

  it('ends two changes due in one advance in time order, each with a party of its own', () => {
    let state = addCharacter(ready('Swordman', 60, 40), data, { job: 'Swordman', baseLevel: 60, jobLevel: 40 }).state
    state = { ...state, characters: { ...state.characters, c2: { ...characterIn(state, 'c2'), skillPoints: 0 } } }
    state = give(state, ...KNIGHT_ITEMS.map(([id, amount]): [number, number] => [id, amount * 2]))
    state = play(state, data, { kind: 'startJobChange', characterId: 'c2', toJob: 'Knight' })
    state = run(state, 1000)
    state = play(state, data, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' })
    const done = advance(state, data, 5 * HOUR)
    expect(done.events.flatMap((event) => (event.kind === 'jobChanged' ? [event.characterId] : []))).toEqual(['c2', 'c1'])
    expect([characterIn(done.state, 'c2').partyId, characterIn(done.state, 'c1').partyId]).toEqual(['p3', 'p4'])
    expect([done.state.parties.p3!.members, done.state.parties.p4!.members]).toEqual([['c2'], ['c1']])
  })

  it('drops a waiting change that is off the path or names no row; the character comes back unchanged', () => {
    const base = ready('Swordman', 60, 40)
    const { p1: _gone, ...noParties } = base.parties
    for (const toJob of ['Wizard', 'Nope']) {
      const odd = { ...base, parties: noParties, characters: { c1: { ...characterIn(base, 'c1'), partyId: null, jobChange: { toJob, readyAtMs: base.clockMs } } } }
      const done = advance(odd, data, 1)
      expect(characterIn(done.state, 'c1')).toMatchObject({ job: 'Swordman', jobChange: null, partyId: 'p2' })
      expect(done.events.some((event) => event.kind === 'jobChanged')).toBe(false)
    }
  })

  it('grants quest skills whatever the tree order, and only at the entry levels', () => {
    const entry = (skillId: number, requires: { skillId: number; level: number }[], minJobLevel = 0) => ({ skillId, maxLevel: 1, fromJob: 'X', minBaseLevel: 0, minJobLevel, requires })
    const fake: GameData = { ...data, skillTree: () => ({ job: 'Acolyte', skills: [entry(SKILL.AL_HOLYLIGHT, [{ skillId: 147, level: 1 }]), entry(147, [])] }) }
    const acolyte = { ...characterIn(ready('Acolyte', 10, 1), 'c1'), skills: {} }
    expect(withQuestSkills(acolyte, fake).skills).toEqual({ 147: 1, [SKILL.AL_HOLYLIGHT]: 1 })
    const gated: GameData = { ...data, skillTree: () => ({ job: 'Acolyte', skills: [entry(147, [], 5)] }) }
    expect(withQuestSkills(acolyte, gated).skills).toEqual({})
    expect(withQuestSkills({ ...acolyte, jobLevel: 5 }, gated).skills).toEqual({ 147: 1 })
  })
})

describe('normalizeJobChanges and detachWaitingCharacters', () => {
  it('rounds the time up and is idempotent', () => {
    const base = ready('Swordman', 60, 40)
    const raw = JSON.parse(JSON.stringify({ ...base, characters: { c1: { ...characterIn(base, 'c1'), jobChange: { toJob: 'Knight', readyAtMs: 10.5 } } } }))
    const once = normalizeJobChanges(raw) as GameState
    expect(characterIn(once, 'c1').jobChange).toEqual({ toJob: 'Knight', readyAtMs: 11 })
    expect(normalizeJobChanges(once)).toBe(once)
    expect(normalizeJobChanges(base)).toBe(base)
  })

  it('takes a waiting character out of a solo party when the save is loaded', () => {
    const base = ready('Swordman', 60, 40)
    const saved = { ...base, characters: { c1: { ...characterIn(base, 'c1'), jobChange: { toJob: 'Knight', readyAtMs: 10 } } } }
    const loaded = parseSave(serializeSave(saved))
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(characterIn(loaded.state, 'c1').partyId).toBeNull()
    expect(loaded.state.parties.p1).toBeUndefined()
    expect(detachWaitingCharacters(loaded.state)).toBe(loaded.state)
  })

  it('takes a waiting character out of a party in a fight, as leaveParty does', () => {
    const { state: fighting, hpInFight } = pairInFight()
    const saved = { ...fighting, characters: { ...fighting.characters, c1: { ...characterIn(fighting, 'c1'), jobChange: { toJob: 'Knight', readyAtMs: fighting.clockMs + 10 } } } }
    const loaded = parseSave(serializeSave(saved))
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(characterIn(loaded.state, 'c1')).toMatchObject({ partyId: null, hp: hpInFight })
    expect(loaded.state.parties.p1).toMatchObject({ members: ['c2'], encounter: null, activity: { kind: 'fighting', nextEncounterAtMs: fighting.clockMs } })
  })

  it('rejects a malformed jobChange in a save', () => {
    const base = ready('Swordman', 60, 40)
    const bad = { ...base, characters: { c1: { ...characterIn(base, 'c1'), partyId: null, jobChange: { toJob: 'Knight', readyAtMs: 'soon' } } } }
    const text = serializeSave(bad as unknown as GameState)
    expect(parseSave(text)).toMatchObject({ error: 'invalid' })
    expect(jobChangeRow('Knight')?.waitMs).toBe(tuning.jobChangeWaitMs.second)
  })
})
