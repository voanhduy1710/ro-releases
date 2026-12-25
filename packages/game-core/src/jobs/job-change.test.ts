import { describe, expect, it } from 'vitest'
import { pointsSpent } from '../character/stat-points.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { applyCommand } from '../engine/commands.ts'
import type { Command, CommandError } from '../engine/command-types.ts'
import { playerFighter } from '../engine/fighter.ts'
import { KNIGHT, addCharacter, characterIn, debugGame, farmAt, play, skillId } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import type { GameEvent } from '../fight/events.ts'
import { itemId } from '../fight/test-kit.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { SKILL } from '../skills/ids.ts'
import type { Character, GameState } from '../state/types.ts'
import { REBIRTH_JOB } from './job-change-table.ts'
import { REBIRTH_STAT_POINTS, jobChangeRows } from './job-change.ts'

const data = loadTestData()
const HOUR = 3_600_000

const KNIGHT_ITEMS: [string, number][] = [
  ["Elder_Pixie's_Beard", 5],
  ['Wing_Of_Red_Bat', 5],
  ['Orcish_Voucher', 5],
  ['Moth_Dust', 5],
  ['Reptile_Tongue', 5],
  ["Wild_Boar's_Mane", 5]
]

/** The skills of a Swordman who spent every point: Basic Skill 9 and 49 Swordman points. */
const SPENT_SWORDMAN: Record<string, number> = { NV_BASIC: 9, SM_BASH: 10, SM_PROVOKE: 10, SM_MAGNUM: 10, SM_ENDURE: 10, SM_RECOVERY: 9 }

function change(state: GameState, id: string, changes: Partial<Character>): GameState {
  return { ...state, characters: { ...state.characters, [id]: { ...characterIn(state, id), ...changes } } }
}

/** Adds a character with no skill point left (as a build plan leaves it), the skills named set directly. */
function withCharacterOf(state: GameState, build: Build, extra: Partial<Character> = {}): { state: GameState; id: string } {
  const { skills: _set, ...rest } = build
  const made = addCharacter(state, data, rest)
  const skills: Character['skills'] = { ...characterIn(made.state, made.id).skills }
  for (const [name, level] of Object.entries(build.skills ?? {})) skills[skillId(data, name)] = level
  return { state: change(made.state, made.id, { skillPoints: 0, skills, ...extra }), id: made.id }
}

const swordman = (jobLevel = 40): GameState =>
  withCharacterOf(debugGame(), { job: 'Swordman', baseLevel: 50, jobLevel, skills: SPENT_SWORDMAN }).state

const give = (state: GameState, items: [string, number][]): GameState =>
  play(state, data, ...items.map(([name, amount]): Command => ({ kind: 'debugGiveItem', itemId: itemId(data, name), amount })))

const start = (state: GameState, toJob: string, characterId = 'c1') => applyCommand(state, data, { kind: 'startJobChange', characterId, toJob })

function refusal(state: GameState, command: Command): CommandError | null {
  const result = applyCommand(state, data, command)
  if (result.error !== null) expect(result.state).toBe(state)
  return result.error
}

describe('startJobChange', () => {
  it('refuses a Knight change with 4 of the 6 item kinds and takes nothing', () => {
    const state = give(swordman(), KNIGHT_ITEMS.slice(0, 4))
    const error = refusal(state, { kind: 'startJobChange', characterId: 'c1', toJob: 'Knight' })
    expect(error).toMatchObject({
      kind: 'missingItems',
      missing: [
        { itemId: itemId(data, 'Reptile_Tongue'), need: 5, have: 0 },
        { itemId: itemId(data, "Wild_Boar's_Mane"), need: 5, have: 0 }
      ]
    })
  })

  it('takes the items, sends the Swordman out of its party, and makes a Knight 4 hours later whose tree is open', () => {
    const before = give(swordman(), [...KNIGHT_ITEMS, ['Moth_Dust', 2]])
    const started = start(before, 'Knight')
    expect(started.error).toBeNull()
    const state = started.state
    expect(state.account.storage.stacks[itemId(data, 'Moth_Dust')]).toBe(2)
    for (const [name] of KNIGHT_ITEMS.filter(([name]) => name !== 'Moth_Dust')) expect(state.account.storage.stacks[itemId(data, name)]).toBeUndefined()
    const waiting = characterIn(state, 'c1')
    // Owner 2026-12-11: the party is remembered for the return; as its only member left, it is removed and its
    // settings go with the change (fix round 1).
    expect(waiting.jobChange).toMatchObject({ toJob: 'Knight', readyAtMs: before.clockMs + 14_400_000, partyId: 'p1', party: { id: 'p1' } })
    expect(waiting.partyId).toBeNull()
    expect(state.parties.p1).toBeUndefined()
    expect(started.events).toEqual([{ kind: 'jobChangeStarted', atMs: before.clockMs, characterId: 'c1', toJob: 'Knight', readyAtMs: before.clockMs + 14_400_000 }])
    const withTarget = play(state, data, { kind: 'createParty', name: 'Waiting' })
    expect(refusal(withTarget, { kind: 'assignToParty', characterId: 'c1', partyId: 'p2' })).toMatchObject({ kind: 'rule', rule: 'changingJob' })
    expect(refusal(state, { kind: 'startJobChange', characterId: 'c1', toJob: 'Crusader' })).toMatchObject({ kind: 'alreadyChanging', toJob: 'Knight' })

    const { state: done, events } = advance(withTarget, data, 14_400_000 + 5_000)
    const knight = characterIn(done, 'c1')
    expect(knight).toMatchObject({ job: 'Knight', jobLevel: 1, jobExp: 0, baseLevel: 50, skillPoints: 0, jobChange: null, partyId: 'p1' })
    expect(events).toContainEqual({ kind: 'jobChanged', atMs: before.clockMs + 14_400_000, characterId: 'c1', job: 'Knight' })
    expect(events).toContainEqual({ kind: 'jobChangeRejoined', atMs: before.clockMs + 14_400_000, characterId: 'c1', partyId: 'p1' })
    const fighter = playerFighter(knight, done, data)
    expect([knight.hp, knight.sp]).toEqual([fighter.maxHp, fighter.maxSp])
    // With a skill point the Knight learns Spear Mastery: the Swordman's 49 points open the Knight tree.
    const levelled = change(done, 'c1', { jobLevel: 2, skillPoints: 1 })
    const learned = play(levelled, data, { kind: 'learnSkill', characterId: 'c1', skillId: skillId(data, 'KN_SPEARMASTERY') })
    expect(characterIn(learned, 'c1').skills[skillId(data, 'KN_SPEARMASTERY')]).toBe(1)
    // Back into a party by hand.
    expect(characterIn(play(done, data, { kind: 'assignToParty', characterId: 'c1', partyId: 'p2' }), 'c1').partyId).toBe('p2')
  })

  it('finishes exactly at readyAtMs, not a millisecond before', () => {
    const state = start(give(swordman(), KNIGHT_ITEMS), 'Knight').state
    const readyAtMs = characterIn(state, 'c1').jobChange?.readyAtMs as number
    const almost = advance(state, data, readyAtMs - state.clockMs - 1)
    expect(characterIn(almost.state, 'c1').job).toBe('Swordman')
    expect(almost.events.some((e) => e.kind === 'jobChanged')).toBe(false)
    const exactly = advance(almost.state, data, 1)
    expect(characterIn(exactly.state, 'c1').job).toBe('Knight')
    expect(exactly.events).toEqual([
      { kind: 'jobChanged', atMs: readyAtMs, characterId: 'c1', job: 'Knight' },
      { kind: 'jobChangeRejoined', atMs: readyAtMs, characterId: 'c1', partyId: 'p1' }
    ])
    expect(advance(state, data, readyAtMs - state.clockMs).state).toEqual(exactly.state)
  })

  it('refuses for each missing condition, in the order of the rules', () => {
    const at = (jobLevel: number, extra: Partial<Character> = {}) => change(swordman(jobLevel), 'c1', extra)
    const ask = (state: GameState, toJob: string) => refusal(state, { kind: 'startJobChange', characterId: 'c1', toJob })
    expect(ask(at(39), 'Knight')).toMatchObject({ kind: 'jobLevelTooLow', need: 40, have: 39 })
    expect(ask(at(40, { skillPoints: 3 }), 'Knight')).toMatchObject({ kind: 'unspentSkillPoints', skillPoints: 3 })
    expect(ask(at(40), 'Wizard')).toMatchObject({ kind: 'rule', rule: 'wrongJob' })
    expect(ask(at(40), 'Wizzard')).toMatchObject({ kind: 'unknownJob' })
    expect(ask(at(40), 'Novice')).toMatchObject({ kind: 'rule', rule: 'noJobChange' })
    expect(ask(at(40), 'Super_Novice')).toMatchObject({ kind: 'rule', rule: 'noJobChange' })
    expect(ask(at(40), 'Lord_Knight')).toMatchObject({ kind: 'rule', rule: 'wrongJob' })
    expect(applyCommand(at(40), data, { kind: 'startJobChange', characterId: 'c9', toJob: 'Knight' }).error?.kind).toBe('unknownCharacter')

    const mage = withCharacterOf(debugGame(), { job: 'Mage', baseLevel: 50, jobLevel: 40 }).state
    expect(ask(give(mage, [['Feather_Of_Birds', 50], ['Fluff', 50], ['Iron_Ore', 25]]), 'Sage')).toMatchObject({ kind: 'notEnoughZeny', need: 30_000, have: 0 })
  })

  it('lets a male Archer start Bard but not a female one, who may start Dancer', () => {
    const archer = (gender: Character['gender']) => withCharacterOf(debugGame(), { job: 'Archer', baseLevel: 50, jobLevel: 40 }, { gender }).state
    expect(refusal(archer('Female'), { kind: 'startJobChange', characterId: 'c1', toJob: 'Bard' })).toMatchObject({ kind: 'rule', rule: 'wrongGender' })
    expect(start(give(archer('Male'), [['Hinalle', 1], ['Wooden_Block', 60]]), 'Bard').error).toBeNull()
    expect(refusal(archer('Male'), { kind: 'startJobChange', characterId: 'c1', toJob: 'Dancer' })).toMatchObject({ kind: 'rule', rule: 'wrongGender' })
    const dancer = give(play(archer('Female'), data, { kind: 'debugGiveZeny', amount: 10_000 }), [['Sticky_Mucus', 20], ['Jellopy', 3], ['Red_Potion', 5], ['Shoes', 1]])
    const started = start(dancer, 'Dancer')
    expect(started.error).toBeNull()
    expect(started.state.account.zeny).toBe(0)
    // Shoes are equipment: the piece in the storage is the one handed in.
    expect(Object.values(started.state.account.storage.pieces).some((piece) => piece.itemId === itemId(data, 'Shoes'))).toBe(false)
  })

  it('hands in a plain piece before a carded one, even one with a higher refine', () => {
    const archer = withCharacterOf(debugGame(), { job: 'Archer', baseLevel: 50, jobLevel: 40 }, { gender: 'Female' }).state
    let state = give(play(archer, data, { kind: 'debugGiveZeny', amount: 10_000 }), [['Sticky_Mucus', 20], ['Jellopy', 3], ['Red_Potion', 5]])
    const shoes = itemId(data, 'Shoes')
    state = play(
      state,
      data,
      { kind: 'debugGiveItem', itemId: shoes, refine: 1 },
      { kind: 'debugGiveItem', itemId: shoes, cards: [itemId(data, 'Poring_Card')] }
    )
    const started = start(state, 'Dancer')
    expect(started.error).toBeNull()
    const left = Object.values(started.state.account.storage.pieces).filter((piece) => piece.itemId === shoes)
    expect(left.map((piece) => [piece.refine, piece.cards])).toEqual([[0, [itemId(data, 'Poring_Card')]]])
  })

  it('takes an equipment hand-in only from pieces nobody wears', () => {
    // Dancer's Shoes (dancer.txt:293); the Priest's chosen Rosary was dropped (owner 2026-11-30: reference items only).
    const archer = withCharacterOf(debugGame(), { job: 'Archer', baseLevel: 50, jobLevel: 40, gear: ['Shoes'] }, { gender: 'Female' }).state
    const paid = give(play(archer, data, { kind: 'debugGiveZeny', amount: 10_000 }), [['Sticky_Mucus', 20], ['Jellopy', 3], ['Red_Potion', 5]])
    const ask = { kind: 'startJobChange', characterId: 'c1', toJob: 'Dancer' } as const
    expect(refusal(paid, ask)).toMatchObject({ kind: 'missingItems', missing: [{ itemId: itemId(data, 'Shoes'), need: 1, have: 0 }] })
    const started = start(give(paid, [['Shoes', 1]]), 'Dancer')
    expect(started.error).toBeNull()
    const worn = characterIn(started.state, 'c1').equipment.shoes
    expect(worn).toBeDefined()
    expect(started.state.account.storage.pieces[worn as string]?.itemId).toBe(itemId(data, 'Shoes'))
  })

  it('makes a 1st job from a Novice with Basic Skill 9 after one hour', () => {
    const novice = withCharacterOf(debugGame(), { job: 'Novice', baseLevel: 15, jobLevel: 10, skills: { NV_BASIC: 9 } }).state
    expect(refusal(change(novice, 'c1', { skills: { [SKILL.NV_BASIC]: 8 } }), { kind: 'startJobChange', characterId: 'c1', toJob: 'Merchant' })).toMatchObject({
      kind: 'rule',
      rule: 'basicSkillTooLow'
    })
    const paid = play(novice, data, { kind: 'debugGiveZeny', amount: 1_000 })
    const started = start(paid, 'Merchant')
    expect(characterIn(started.state, 'c1').jobChange?.readyAtMs).toBe(paid.clockMs + HOUR)
    expect(characterIn(advance(started.state, data, HOUR).state, 'c1')).toMatchObject({ job: 'Merchant', jobLevel: 1 })
  })
})

describe('jobChangeRows', () => {
  it('lists the rows from the character\'s job with what each still lacks', () => {
    const state = give(swordman(38), KNIGHT_ITEMS.slice(0, 5))
    const rows = jobChangeRows(characterIn(state, 'c1'), data, state)
    expect(rows.map((offer) => offer.row.toJob)).toEqual(['Knight', 'Crusader'])
    expect(rows[0]?.missing).toEqual([
      { kind: 'jobLevel', need: 40, have: 38 },
      { kind: 'item', itemId: itemId(data, "Wild_Boar's_Mane"), need: 5, have: 0 }
    ])
    expect(jobChangeRows(characterIn(state, 'c1'), data)[0]?.missing).toEqual([{ kind: 'jobLevel', need: 40, have: 38 }])
    const ready = start(give(swordman(), KNIGHT_ITEMS), 'Knight').state
    expect(jobChangeRows(characterIn(ready, 'c1'), data, ready)).toEqual([])
  })
})

/** A Knight at base 99 / job 50 with every point spent, its Claymore worn, and the zeny for Rebirth. */
function rebirthReady(baseLevel = 99): GameState {
  const made = withCharacterOf(debugGame(), { ...KNIGHT, baseLevel, jobLevel: 50, skills: { ...SPENT_SWORDMAN, KN_SPEARMASTERY: 10 } })
  const plan = { stats: [{ stat: 'str' as const, upTo: 5 }], skills: [] }
  return play(change(made.state, made.id, { buildPlan: plan }), data, { kind: 'debugGiveZeny', amount: 1_285_000 })
}

describe('rebirth', () => {
  it('is refused at base level 98', () => {
    expect(refusal(rebirthReady(98), { kind: 'rebirth', characterId: 'c1' })).toMatchObject({ kind: 'rule', rule: 'baseLevelTooLow' })
    const poor = change(rebirthReady(), 'c1', {})
    const broke = { ...poor, account: { ...poor.account, zeny: 1_284_999 } }
    expect(refusal(broke, { kind: 'rebirth', characterId: 'c1' })).toMatchObject({ kind: 'notEnoughZeny', need: 1_285_000 })
  })

  it('makes a Novice High with 100 stat points 8 hours later, gear off and the build plan kept', () => {
    const before = rebirthReady()
    const claymore = characterIn(before, 'c1').equipment.rightHand as string
    const started = applyCommand(before, data, { kind: 'rebirth', characterId: 'c1' })
    expect(started.error).toBeNull()
    expect(started.state.account.zeny).toBe(0)
    expect(characterIn(started.state, 'c1').jobChange).toMatchObject({ toJob: REBIRTH_JOB, readyAtMs: before.clockMs + 28_800_000, partyId: 'p1', party: { id: 'p1' } })

    const halfway = advance(started.state, data, 28_800_000 - 1).state
    expect(characterIn(halfway, 'c1').job).toBe('Knight')
    const { state, events } = advance(halfway, data, 1)
    expect(events).toEqual([
      { kind: 'jobChanged', atMs: before.clockMs + 28_800_000, characterId: 'c1', job: REBIRTH_JOB },
      { kind: 'jobChangeRejoined', atMs: before.clockMs + 28_800_000, characterId: 'c1', partyId: 'p1' }
    ])
    const reborn = characterIn(state, 'c1')
    // 100 stat points (pc.cpp:9270); the kept build plan (STR to 5) spends 8 of them at once, 2 for each point of STR.
    expect(REBIRTH_STAT_POINTS).toBe((data.statPoints.points[0] as number) + 52)
    expect(reborn).toMatchObject({ job: REBIRTH_JOB, baseLevel: 1, jobLevel: 1, baseExp: 0, jobExp: 0, skillPoints: 0, rebornFrom: 'Knight', jobChange: null })
    expect(reborn.buildPlan).toEqual(characterIn(before, 'c1').buildPlan)
    expect({ ...reborn.stats, str: 1 }).toEqual({ str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 })
    expect(reborn.stats.str).toBe(5)
    expect(reborn.statPoints).toBe(REBIRTH_STAT_POINTS - 8)
    // First Aid and Play Dead, as the Valkyrie (valkyrie.txt:154-155) and pc_resetlvl (pc.cpp:9272-9273) give them.
    expect(reborn.skills).toEqual({ [SKILL.NV_FIRSTAID]: 1, [skillId(data, 'NV_TRICKDEAD')]: 1 })
    // The Claymore stays in the storage; the Valkyrie's Knife and Cotton Shirt are worn.
    expect(Object.values(reborn.equipment)).not.toContain(claymore)
    expect(state.account.storage.pieces[claymore]).toBeDefined()
    const worn = Object.values(reborn.equipment).map((id) => state.account.storage.pieces[id as string]?.itemId)
    expect(worn.sort()).toEqual([itemId(data, 'Knife_'), itemId(data, 'Cotton_Shirt_')].sort())
    const fighter = playerFighter(reborn, state, data)
    expect([reborn.hp, reborn.sp]).toEqual([fighter.maxHp, fighter.maxSp])
  })

  it('puts everything the Knight carried back into the storage and clears its statuses', () => {
    const potion = itemId(data, 'White_Potion')
    const ready = change(rebirthReady(), 'c1', { carried: { [potion]: 120 }, statuses: { Blessing: { endsAtMs: 10 ** 12, level: 10 } } })
    const stored = ready.account.storage.stacks[potion] ?? 0
    const started = applyCommand(ready, data, { kind: 'rebirth', characterId: 'c1' }).state
    const done = advance(started, data, 28_800_000).state
    const reborn = characterIn(done, 'c1')
    expect(reborn).toMatchObject({ job: REBIRTH_JOB, carried: {}, statuses: {}, ammo: null })
    expect(done.account.storage.stacks[potion]).toBe(stored + 120)
  })

  it('gear in the bag comes back as pieces, which can be worn, not as a stack', () => {
    const knife = itemId(data, 'Knife')
    const ready = change(rebirthReady(), 'c1', { carried: { [knife]: 2 } })
    const knives = (state: GameState): number => Object.values(state.account.storage.pieces).filter((piece) => piece.itemId === knife).length
    const done = advance(applyCommand(ready, data, { kind: 'rebirth', characterId: 'c1' }).state, data, 28_800_000).state
    expect(knives(done)).toBe(knives(ready) + 2)
    expect(done.account.storage.stacks[knife]).toBeUndefined()
  })

  it('debugSetLevel counts the 52 transcendent points of a reborn character', () => {
    const reborn = advance(applyCommand(rebirthReady(), data, { kind: 'rebirth', characterId: 'c1' }).state, data, 28_800_000).state
    const earned = (state: GameState) => characterIn(state, 'c1').statPoints + pointsSpent(characterIn(state, 'c1').stats)
    expect(earned(reborn)).toBe(REBIRTH_STAT_POINTS)
    expect(earned(play(reborn, data, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 1 }))).toBe(100)
    expect(earned(play(reborn, data, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 99 }))).toBe(1325)
    // A normal Knight at 99 has the table's 1273.
    expect(earned(play(rebirthReady(), data, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 99 }))).toBe(1273)
  })

  it('opens only the transcendent path of the old 2nd job, with no wait', () => {
    const reborn = advance(applyCommand(rebirthReady(), data, { kind: 'rebirth', characterId: 'c1' }).state, data, 28_800_000).state
    const novice = change(reborn, 'c1', { jobLevel: 10, skills: { [SKILL.NV_BASIC]: 9, [SKILL.NV_FIRSTAID]: 1 }, skillPoints: 0 })
    expect(jobChangeRows(characterIn(novice, 'c1'), data, novice).filter((offer) => offer.missing.length === 0).map((offer) => offer.row.toJob)).toEqual([
      'Swordman_High'
    ])
    expect(refusal(novice, { kind: 'startJobChange', characterId: 'c1', toJob: 'Mage_High' })).toMatchObject({ kind: 'rule', rule: 'wrongRebirthPath' })
    const high = start(novice, 'Swordman_High')
    expect(high.events?.map((e) => e.kind)).toEqual(['jobChangeStarted', 'jobChanged'])
    expect(characterIn(high.state, 'c1')).toMatchObject({ job: 'Swordman_High', jobLevel: 1, jobChange: null })

    const ready = change(high.state, 'c1', { jobLevel: 40, skillPoints: 0 })
    expect(refusal(ready, { kind: 'startJobChange', characterId: 'c1', toJob: 'Paladin' })).toMatchObject({ kind: 'rule', rule: 'wrongRebirthPath' })
    const lord = start(ready, 'Lord_Knight')
    expect(lord.error).toBeNull()
    expect(characterIn(lord.state, 'c1')).toMatchObject({ job: 'Lord_Knight', jobLevel: 1, rebornFrom: 'Knight' })

    // A Swordman High that was never reborn (made by debug command) has no path.
    const stray = withCharacterOf(debugGame(), { job: 'Swordman_High', baseLevel: 60, jobLevel: 40 }).state
    expect(refusal(stray, { kind: 'startJobChange', characterId: 'c1', toJob: 'Lord_Knight' })).toMatchObject({ kind: 'rule', rule: 'wrongRebirthPath' })
  })
})

describe('the wait (Review Focus 3)', () => {
  it('survives a save exported and imported, and finishes while advancing hour by hour', () => {
    const state = start(give(swordman(), KNIGHT_ITEMS), 'Knight').state
    const loaded = parseSave(serializeSave(state))
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(characterIn(loaded.state, 'c1').jobChange).toEqual(characterIn(state, 'c1').jobChange)
    let after = loaded.state
    for (let hour = 0; hour < 5; hour++) after = advance(after, data, HOUR, undefined, { collectEvents: false }).state
    expect(characterIn(after, 'c1')).toMatchObject({ job: 'Knight', jobLevel: 1, jobChange: null })
    expect(after).toEqual(advance(state, data, 5 * HOUR).state)
  })

  it('is not disturbed by the old party fighting on and wiping meanwhile', () => {
    // c1 changes job; c2, a weak Swordman, stays in party p1 and keeps dying in the Sphinx.
    let state = give(swordman(), KNIGHT_ITEMS)
    state = withCharacterOf(state, { name: 'Weak', job: 'Swordman', baseLevel: 20, jobLevel: 10 }).state
    state = play(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    state = farmAt(state, data, 'in_sphinx4', 'p1')
    state = advance(state, data, 30_000).state
    const started = start(state, 'Knight')
    expect(started.error).toBeNull()
    expect(started.state.parties.p1?.members).toEqual(['c2'])
    const readyAtMs = characterIn(started.state, 'c1').jobChange?.readyAtMs as number

    const events: GameEvent[] = []
    let after = started.state
    for (let step = 0; step < 5; step++) {
      const stepped = advance(after, data, HOUR)
      after = stepped.state
      events.push(...stepped.events)
    }
    expect(events.filter((e) => e.kind === 'encounterEnd' && e.result === 'playersDead').length).toBeGreaterThan(0)
    expect(events.filter((e) => e.kind === 'jobChanged')).toEqual([{ kind: 'jobChanged', atMs: readyAtMs, characterId: 'c1', job: 'Knight' }])
    // Owner 2026-12-11: back in p1, which c2 kept alive.
    expect(events.filter((e) => e.kind === 'jobChangeRejoined')).toEqual([{ kind: 'jobChangeRejoined', atMs: readyAtMs, characterId: 'c1', partyId: 'p1' }])
    expect(characterIn(after, 'c1')).toMatchObject({ job: 'Knight', partyId: 'p1' })
    expect(after.parties.p1?.members).toEqual(['c2', 'c1'])
    // Events stay in time order across the moment of the change.
    const times = events.map((e) => e.atMs)
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })

  it('ends even on a state (never validated) with a fractional readyAtMs or clock: the change is due at the next whole ms', () => {
    const waiting = change(swordman(), 'c1', { jobChange: { toJob: 'Knight', readyAtMs: 1000.5 } })
    const base = { ...waiting, clockMs: 0 }
    const { state, events } = advance(base, data, 2_000)
    expect(state.clockMs).toBe(2_000)
    expect(characterIn(state, 'c1')).toMatchObject({ job: 'Knight', jobChange: null })
    expect(events.filter((e) => e.kind === 'jobChanged')).toEqual([{ kind: 'jobChanged', atMs: 1_001, characterId: 'c1', job: 'Knight' }])

    const halfClock = advance({ ...base, clockMs: 0.5, characters: { c1: { ...characterIn(base, 'c1'), jobChange: { toJob: 'Knight', readyAtMs: 1_000 } } } }, data, 2_000)
    expect(halfClock.state.clockMs).toBe(2_000.5)
    expect(characterIn(halfClock.state, 'c1')).toMatchObject({ job: 'Knight', jobChange: null })
  })

  it('drops a change to a job that does not exist or that no row leads to from the character\'s job', () => {
    const archer = withCharacterOf(debugGame(), { job: 'Archer', baseLevel: 50, jobLevel: 40 }, { gender: 'Male' }).state
    const cases: [GameState, string, string][] = [
      [swordman(), 'Bogus', 'Swordman'],
      [swordman(), 'Lord_Knight', 'Swordman'],
      [swordman(), 'Wizard', 'Swordman'],
      [archer, 'Dancer', 'Archer']
    ]
    for (const [from, toJob, job] of cases) {
      const state = change(from, 'c1', { jobChange: { toJob, readyAtMs: 1_000 } })
      const { state: after, events } = advance({ ...state, clockMs: 0 }, data, 2_000)
      expect(characterIn(after, 'c1'), toJob).toMatchObject({ job, jobChange: null, jobLevel: 40 })
      expect(after.account, toJob).toEqual(state.account)
      expect(events.filter((e) => e.kind.startsWith('job')), toJob).toEqual([{ kind: 'jobChangeDropped', atMs: 1_000, characterId: 'c1', toJob }])
    }
    // A transcendent row needs the matching Rebirth: a Swordman High reborn from a Wizard cannot become a Lord Knight.
    const high = withCharacterOf(debugGame(), { job: 'Swordman_High', baseLevel: 60, jobLevel: 40 }, { rebornFrom: 'Wizard', jobChange: { toJob: 'Lord_Knight', readyAtMs: 1_000 } })
    const after = advance({ ...high.state, clockMs: 0 }, data, 2_000).state
    expect(characterIn(after, 'c1')).toMatchObject({ job: 'Swordman_High', jobChange: null })
  })

  it('debugSetLevel refuses to change the job of a character waiting for a change', () => {
    const waiting = start(give(swordman(), KNIGHT_ITEMS), 'Knight').state
    expect(refusal(waiting, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 60, job: 'Crusader' })).toMatchObject({ kind: 'rule', rule: 'alreadyChanging' })
    expect(characterIn(play(waiting, data, { kind: 'debugSetLevel', characterId: 'c1', baseLevel: 60 }), 'c1').baseLevel).toBe(60)
  })

  it('gives the same result for one 8-hour step and 480 one-minute steps, with a party fighting meanwhile', () => {
    let state = swordman()
    const waits = [1, 2_345_678, 4 * HOUR + 59_999, 4 * HOUR + 60_000, 7 * HOUR + 30_001, 8 * HOUR - 1]
    for (const [index, wait] of waits.entries()) {
      const toJob = ['Swordman', 'Mage', 'Archer', 'Acolyte', 'Merchant', 'Thief'][index] as string
      const made = withCharacterOf(state, { name: `Novice${index}`, job: 'Novice', baseLevel: 15, jobLevel: 10, skills: { NV_BASIC: 9 } })
      state = change(made.state, made.id, { partyId: null, jobChange: { toJob, readyAtMs: state.clockMs + wait } })
    }
    state = { ...state, parties: { ...state.parties, p1: { ...(state.parties.p1 as GameState['parties'][string]), members: ['c1'] } } }
    state = farmAt(state, data, 'prt_fild08', 'p1')
    const startMs = state.clockMs

    const whole = advance(state, data, 8 * HOUR)
    let sliced = state
    const slicedEvents: GameEvent[] = []
    for (let minute = 0; minute < 480; minute++) {
      const stepped = advance(sliced, data, 60_000)
      sliced = stepped.state
      slicedEvents.push(...stepped.events)
    }
    expect(sliced).toEqual(whole.state)
    expect(slicedEvents).toEqual(whole.events)
    expect(whole.state.clockMs).toBe(startMs + 28_800_000)
    expect(whole.events.filter((e) => e.kind === 'jobChanged')).toHaveLength(waits.length)
    expect(whole.events.some((e) => e.kind === 'encounterEnd')).toBe(true)
    const times = whole.events.map((e) => e.atMs)
    expect(times).toEqual([...times].sort((a, b) => a - b))
    expect(advance(whole.state, data, 0).state).toBe(whole.state)
  })

  it('80 hours in one step with a party farming and every event collected does not overflow the call stack', () => {
    let state = swordman()
    state = change(state, 'c1', { partyId: null })
    state = withCharacterOf(state, { name: 'Farmer', job: 'Knight', baseLevel: 60, jobLevel: 40 }).state
    state = change(state, 'c1', { jobChange: { toJob: 'Knight', readyAtMs: state.clockMs + HOUR } })
    state = play(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    state = farmAt(state, data, 'prt_fild08', 'p1')
    const stepped = advance(state, data, 80 * HOUR)
    expect(stepped.events.filter((e) => e.kind === 'jobChanged')).toHaveLength(1)
    expect(stepped.events.length).toBeGreaterThan(100_000)
  }, 300_000)

  it('handles two characters changing at once', () => {
    let state = give(swordman(), KNIGHT_ITEMS)
    state = withCharacterOf(state, { name: 'Mage', job: 'Mage', baseLevel: 50, jobLevel: 40 }).state
    state = give(state, [['Red_Gemstone', 10], ['Blue_Gemstone', 10], ['Yellow_Gemstone', 10]])
    state = start(state, 'Knight', 'c1').state
    state = advance(state, data, HOUR).state
    state = start(state, 'Wizard', 'c2').state
    const { state: done, events } = advance(state, data, 6 * HOUR)
    expect(events.filter((e) => e.kind === 'jobChanged')).toEqual([
      { kind: 'jobChanged', atMs: characterIn(state, 'c1').jobChange?.readyAtMs, characterId: 'c1', job: 'Knight' },
      { kind: 'jobChanged', atMs: characterIn(state, 'c2').jobChange?.readyAtMs, characterId: 'c2', job: 'Wizard' }
    ])
    expect([characterIn(done, 'c1').job, characterIn(done, 'c2').job]).toEqual(['Knight', 'Wizard'])
    expect(done).toEqual(advance(advance(state, data, 3 * HOUR).state, data, 3 * HOUR).state)
  })
})
