import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { openEncounter, startEncounter } from '../fight/encounter.ts'
import type { GameEvent } from '../fight/events.ts'
import { stepEncounter, takeNextAction } from '../fight/step.ts'
import { itemId, monsterOf } from '../fight/test-kit.ts'
import { createRng } from '../rng.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { chooseTurn, skillRulesProblem } from '../rules/skill-rules.ts'
import { SKILL } from '../skills/ids.ts'
import type { Character, Combatant, GameState, SkillRule } from '../state/types.ts'
import { STATUS } from '../statuses/buffs.ts'
import { advance } from './advance.ts'
import { openDraft } from './draft.ts'
import { worldOver } from './fight-world.ts'
import { playerFighter } from './fighter.ts'
import { addCharacter, characterIn, debugGame, farmAt, KNIGHT, pieceOf, play } from './test-kit.ts'
import type { Build } from './test-kit.ts'

const data = loadTestData()
const PUPA = 1008
const LEAF = 610

const of = <K extends GameEvent['kind']>(events: GameEvent[], kind: K): Extract<GameEvent, { kind: K }>[] =>
  events.filter((e): e is Extract<GameEvent, { kind: K }> => e.kind === kind)
const rule = (id: string, when: SkillRule['when'], then: SkillRule['then']): SkillRule => ({ id, when, then })

const ACOLYTE: Build = {
  job: 'Acolyte',
  baseLevel: 50,
  jobLevel: 40,
  stats: { int: 40, dex: 30, vit: 20 },
  gear: ['Mace'],
  skills: { AL_HEAL: 10, AL_BLESSING: 10, AL_INCAGI: 10, AL_ANGELUS: 10 }
}
const SWORDMAN: Build = { job: 'Swordman', baseLevel: 45, jobLevel: 30, stats: { str: 40, vit: 30 }, gear: ['Blade_'] }

/** A game whose party `p1` holds the builds given, `c1`, `c2` … in that order. */
function partyOf(...builds: Build[]): GameState {
  let state = debugGame()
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

/** The party's members as fighters at the HP they have, in a fight against these monsters that starts now. */
function fightOf(state: GameState, mobIds: number[]) {
  const party = state.parties.p1
  if (party === undefined) throw new Error('no party')
  const players: Combatant[] = party.members.map((id) => playerFighter(characterIn(state, id), state, data))
  return startEncounter(players, mobIds.map((mobId, at) => monsterOf(data, mobId, `m${at + 1}`)), state.clockMs, data)
}

describe('support skills on allies', () => {
  const heal = rule('heal', { kind: 'allyHpBelow', percent: 50 }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10 })

  function hurtParty(): GameState {
    let state = partyOf(ACOLYTE, KNIGHT, SWORDMAN)
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [heal] })
    const max = (id: string) => playerFighter(characterIn(state, id), state, data).maxHp
    state = withChanges(state, 'c2', { hp: Math.floor((max('c2') * 45) / 100) })
    return withChanges(state, 'c3', { hp: Math.floor((max('c3') * 30) / 100) })
  }

  it('allyHpBelow 50 → Heal goes at the member at 30%, not the one at 45%', () => {
    const state = hurtParty()
    const enc = fightOf(state, [PUPA])
    const acolyte = enc.players[0] as Combatant
    expect(chooseTurn(characterIn(state, 'c1'), acolyte, enc, data)).toEqual({
      action: { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10, target: 'ally' },
      allyId: 'c3'
    })

    const draft = openDraft(state)
    const { events } = stepEncounter(enc, state.clockMs + 5_000, createRng(1), data, { world: worldOver(draft, data), partyId: 'p1' })
    const healed = of(events, 'heal').find((e) => e.skillId === SKILL.AL_HEAL)
    expect(healed).toMatchObject({ sourceId: 'c1', targetId: 'c3', skillId: SKILL.AL_HEAL })
  })

  it('with no SP it attacks', () => {
    const state = withChanges(hurtParty(), 'c1', { sp: 0 })
    const enc = fightOf(state, [PUPA])
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0] as Combatant, enc, data).action).toEqual({ kind: 'attack' })
  })

  it('a rule list with the new conditions and targets is well formed; a wrong target is refused', () => {
    expect(
      skillRulesProblem([
        heal,
        rule('b', { kind: 'allyLacksStatus', status: STATUS.blessing }, { kind: 'skill', skillId: SKILL.AL_BLESSING, level: 10 }),
        rule('l', { kind: 'allyDead' }, { kind: 'item', itemId: LEAF, target: 'ally' }),
        rule('h', { kind: 'always' }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 1, target: 'ally' })
      ])
    ).toBeNull()
    expect(skillRulesProblem([rule('x', { kind: 'allyLacksStatus' } as never, { kind: 'attack' })])).not.toBeNull()
    expect(skillRulesProblem([rule('x', { kind: 'always' }, { kind: 'item', itemId: LEAF, target: 'enemy' as never })])).not.toBeNull()
  })

  it('Blessing is recast between fights on a member whose buff ran out while the party searched', () => {
    let state = partyOf(ACOLYTE, KNIGHT)
    const bless = rule('bless', { kind: 'allyLacksStatus', status: STATUS.blessing }, { kind: 'skill', skillId: SKILL.AL_BLESSING, level: 10 })
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [bless] })
    // The acolyte's own Blessing still holds; the knight's runs out a second into the search.
    state = withChanges(state, 'c1', { statuses: { [STATUS.blessing]: { endsAtMs: 600_000, level: 10 } } })
    state = withChanges(state, 'c2', { statuses: { [STATUS.blessing]: { endsAtMs: 1_000, level: 10 } } })
    state = farmAt(state, data, 'prt_fild08')
    const spBefore = characterIn(state, 'c1').sp

    const { state: after, events } = advance(state, data, 10_000)
    const start = of(events, 'encounterStart')[0]
    expect(start).toBeDefined()
    const cast = of(events, 'statusStart').filter((e) => e.status === STATUS.blessing)
    // Blessing has no cast and no after-cast delay (`max((int32)time, 0)`, skill.cpp:10493), but the caster is held
    // `min_skill_delay_limit` (100 ms) from cast start (unit.cpp:1983), so the fight starts 100 ms after it lands.
    const landsAt = (start?.atMs ?? 0) - 100
    expect(cast[0]).toMatchObject({ id: 'c2', atMs: landsAt, level: 10, endsAtMs: landsAt + 240_000 })
    expect(cast.filter((e) => e.id === 'c1')).toEqual([])
    expect(of(events, 'skillUsed')[0]).toMatchObject({ sourceId: 'c1', targetId: 'c2', skillId: SKILL.AL_BLESSING, atMs: landsAt })
    // Blessing 10 costs 64 SP (skill_db), paid between fights.
    expect(characterIn(after, 'c1').sp).toBeLessThan(spBefore)
  })

  it('an "all" rule no single ally meets casts nothing between fights (review N1)', () => {
    let state = partyOf(ACOLYTE, KNIGHT, SWORDMAN)
    const when: SkillRule['when'] = { kind: 'all', conditions: [{ kind: 'allyLacksStatus', status: STATUS.blessing }, { kind: 'allyLacksStatus', status: STATUS.increaseAgi }] }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('bless', when, { kind: 'skill', skillId: SKILL.AL_BLESSING, level: 10 })] })
    const held = (status: string) => ({ [status]: { endsAtMs: 600_000, level: 10 } })
    // The acolyte has both; the knight lacks only Blessing, the swordman only Increase AGI: each condition holds for
    // someone, but no ally meets the whole rule.
    state = withChanges(state, 'c1', { statuses: { ...held(STATUS.blessing), ...held(STATUS.increaseAgi) } })
    // The knight is the lowest HP share, so the old lowest-HP fallback would bless it.
    state = withChanges(state, 'c2', { hp: 50, statuses: held(STATUS.increaseAgi) })
    state = withChanges(state, 'c3', { statuses: held(STATUS.blessing) })
    state = farmAt(state, data, 'prt_fild08')
    const searchEnd = (state.parties.p1?.activity as { nextEncounterAtMs: number }).nextEncounterAtMs
    const spBefore = characterIn(state, 'c1').sp
    const { state: after, events } = advance(state, data, searchEnd - state.clockMs)
    expect(of(events, 'encounterStart')[0]?.atMs).toBe(searchEnd)
    expect(of(events, 'skillUsed')).toEqual([])
    expect(characterIn(after, 'c1').sp).toBe(spBefore)
  })

  it('Review fix 5: a Blessing with 100 s still to run is not recast between fights, and costs no SP', () => {
    let state = partyOf(ACOLYTE, KNIGHT)
    const bless = rule('bless', { kind: 'always' }, { kind: 'skill', skillId: SKILL.AL_BLESSING, level: 10 })
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [bless] })
    state = farmAt(state, data, 'prt_fild08')
    const searchEnd = (state.parties.p1?.activity as { nextEncounterAtMs: number }).nextEncounterAtMs
    state = withChanges(state, 'c1', { statuses: { [STATUS.blessing]: { endsAtMs: searchEnd + 100_000, level: 10 } } })
    const spBefore = characterIn(state, 'c1').sp

    const { state: after, events } = advance(state, data, searchEnd - state.clockMs)
    expect(of(events, 'encounterStart')[0]?.atMs).toBe(searchEnd)
    expect(of(events, 'skillUsed')).toEqual([])
    expect(characterIn(after, 'c1').sp).toBe(spBefore)
  })

  it('Review fix 5: an Increase AGI that ran out is recast, and the fight starts later by its cast time (DEX) and after-cast delay', () => {
    let state = partyOf(ACOLYTE, KNIGHT)
    const agi = rule('agi', { kind: 'allyLacksStatus', status: STATUS.increaseAgi }, { kind: 'skill', skillId: SKILL.AL_INCAGI, level: 10 })
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [agi] })
    state = farmAt(state, data, 'prt_fild08')
    const searchEnd = (state.parties.p1?.activity as { nextEncounterAtMs: number }).nextEncounterAtMs
    // The acolyte's own still runs for 200 s; the knight's ran out during the search.
    state = withChanges(state, 'c1', { statuses: { [STATUS.increaseAgi]: { endsAtMs: searchEnd + 200_000, level: 10 } } })
    state = withChanges(state, 'c2', { statuses: { [STATUS.increaseAgi]: { endsAtMs: searchEnd - 1_000, level: 10 } } })
    // 1,000 ms × (150 − 32 DEX: 30 and 2 from the job) / 150 = 786 ms of cast (skill.cpp:10122-10140), then
    // 1,000 ms of after-cast delay.
    expect(playerFighter(characterIn(state, 'c1'), state, data).stats.dex).toBe(32)
    const castEnd = searchEnd + 786

    const { events } = advance(state, data, 60_000)
    expect(of(events, 'skillUsed')).toHaveLength(1)
    expect(of(events, 'skillUsed')[0]).toMatchObject({ sourceId: 'c1', targetId: 'c2', skillId: SKILL.AL_INCAGI, atMs: castEnd })
    expect(of(events, 'statusStart').filter((e) => e.status === STATUS.increaseAgi)[0]).toMatchObject({ id: 'c2', atMs: castEnd, endsAtMs: castEnd + 240_000 })
    expect(of(events, 'encounterStart')[0]?.atMs).toBe(castEnd + 1_000)
  })

  it('Review fix 5: a party with buffs, deaths and kills plays out the same however time is sliced, with a save read back on the way', () => {
    let state = partyOf(
      { ...ACOLYTE, carried: { Leaf_Of_Yggdrasil: 3, Red_Potion: 10 } },
      { ...KNIGHT, baseLevel: 40, stats: { str: 30, agi: 10, vit: 10 } },
      { job: 'Archer', baseLevel: 40, jobLevel: 40, stats: { dex: 40, agi: 20 }, gear: ['Bow'], ammo: 'Arrow' }
    )
    state = play(state, data, {
      kind: 'setSkillRules',
      characterId: 'c1',
      rules: [
        rule('l', { kind: 'allyDead' }, { kind: 'item', itemId: LEAF }),
        rule('h', { kind: 'allyHpBelow', percent: 60 }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10 }),
        rule('b', { kind: 'allyLacksStatus', status: STATUS.blessing }, { kind: 'skill', skillId: SKILL.AL_BLESSING, level: 10 }),
        rule('i', { kind: 'allyLacksStatus', status: STATUS.increaseAgi }, { kind: 'skill', skillId: SKILL.AL_INCAGI, level: 10 }),
        rule('a', { kind: 'always' }, { kind: 'skill', skillId: SKILL.AL_ANGELUS, level: 10 }),
        rule('s', { kind: 'selfSpBelow', percent: 20 }, { kind: 'sit' })
      ]
    })
    state = farmAt(state, data, 'pay_dun00')
    const total = 1_800_000
    const one = advance(state, data, total)
    expect(of(one.events, 'exp').length).toBeGreaterThan(0)
    expect(of(one.events, 'statusStart').some((e) => e.status === STATUS.increaseAgi)).toBe(true)

    const sizes = [7, 1_234, 99_999, 1, 50_000]
    let sliced = state
    const events: GameEvent[] = []
    let done = 0
    let read = false
    for (let i = 0; done < total; i++) {
      const dt = Math.min(sizes[i % sizes.length] as number, total - done)
      const step = advance(sliced, data, dt)
      sliced = step.state
      events.push(...step.events)
      done += dt
      if (!read && done >= total / 2) {
        const parsed = parseSave(serializeSave(sliced))
        if ('error' in parsed) throw new Error(parsed.detail)
        sliced = parsed.state
        read = true
      }
    }
    expect(JSON.stringify(sliced)).toBe(JSON.stringify(one.state))
    expect(JSON.stringify(events)).toBe(JSON.stringify(one.events))
  })

  it('Angelus covers every living member', () => {
    let state = partyOf(ACOLYTE, KNIGHT)
    const angelus = rule('a', { kind: 'selfLacksStatus', status: STATUS.angelus }, { kind: 'skill', skillId: SKILL.AL_ANGELUS, level: 10 })
    state = farmAt(play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [angelus] }), data, 'prt_fild08')
    const { events } = advance(state, data, 10_000)
    const given = of(events, 'statusStart').filter((e) => e.status === STATUS.angelus)
    expect(given.map((e) => e.id).sort()).toEqual(['c1', 'c2'])
  })

  it('allyDead → Yggdrasil Leaf revives the dead member at 10% of its HP, in the fight', () => {
    let state = partyOf({ ...ACOLYTE, carried: { Leaf_Of_Yggdrasil: 2 } }, KNIGHT)
    state = play(state, data, {
      kind: 'setSkillRules',
      characterId: 'c1',
      rules: [rule('leaf', { kind: 'allyDead' }, { kind: 'item', itemId: LEAF })]
    })
    state = withChanges(state, 'c2', { hp: 0 })
    const enc = fightOf(state, [PUPA])
    const knightMax = (enc.players[1] as Combatant).maxHp
    const draft = openDraft(state)
    const { events, encounter } = stepEncounter(enc, state.clockMs + 3_000, createRng(1), data, { world: worldOver(draft, data), partyId: 'p1' })
    const revived = of(events, 'revived')
    expect(revived).toHaveLength(1)
    expect(revived[0]).toMatchObject({ sourceId: 'c1', characterId: 'c2', hp: Math.trunc((knightMax * 10) / 100) })
    expect(characterIn(draft.state, 'c1').carried[LEAF]).toBe(1)
    // Standing again, it fights: it has its turn back.
    expect(encounter.next.c2).toBeDefined()
  })
})

const ZOMBIE = 1015
const PORING = 1002
const BAPHOMET = 1039

/** The party already in a fight on prt_fild08 against these monsters (with these HP), begun now. */
function inFight(state: GameState, monsters: { mobId: number; hp?: number }[]): GameState {
  const placed = farmAt(state, data, 'prt_fild08')
  const party = placed.parties.p1
  if (party === undefined) throw new Error('no party')
  const fighters = monsters.map(({ mobId, hp }, at) => {
    const fighter = monsterOf(data, mobId, `m${at + 1}`)
    return hp === undefined ? fighter : { ...fighter, hp }
  })
  const players = party.members.map((id) => playerFighter(characterIn(placed, id), placed, data))
  const encounter = startEncounter(players, fighters, placed.clockMs, data)
  return { ...placed, parties: { ...placed.parties, p1: { ...party, encounter, activity: { kind: 'fighting', nextEncounterAtMs: null } } } }
}

const deathOf = (events: GameEvent[], id: string) => of(events, 'death').find((e) => e.id === id)

/** Runs the game until the end of the party's first fight (the party then sets out again, which is left out). */
function untilFightEnds(state: GameState): { state: GameState; events: GameEvent[] } {
  const end = of(advance(state, data, 600_000).events, 'encounterEnd')[0]
  if (end === undefined) throw new Error('the fight did not end')
  return advance(state, data, end.atMs - state.clockMs)
}

describe('Review fix 2: exp and loot are paid at each kill (mob_dead)', () => {
  it('the party kills a Zombie and then wipes: those alive at its death keep its exp, and its drops are in storage', () => {
    let state = partyOf(KNIGHT, { ...KNIGHT, name: 'Second' })
    state = { ...state, settings: { ...state.settings, dropRate: 1_000_000 } }
    state = inFight(state, [{ mobId: ZOMBIE, hp: 1 }, { mobId: BAPHOMET }])
    const before = { c1: characterIn(state, 'c1').baseExp, c2: characterIn(state, 'c2').baseExp }

    const { state: after, events } = untilFightEnds(state)
    expect(of(events, 'encounterEnd')[0]?.result).toBe('playersDead')
    const killedAt = deathOf(events, 'm1')?.atMs
    expect(killedAt).toBeDefined()
    const exp = of(events, 'exp').filter((e) => e.atMs === killedAt)
    expect(exp.map((e) => e.characterId)).toEqual(['c1', 'c2'])
    const drops = of(events, 'drop').filter((e) => e.mobId === ZOMBIE)
    expect(drops.length).toBeGreaterThan(0)
    for (const drop of drops) expect(drop.atMs).toBe(killedAt)
    for (const drop of drops) {
      const stored = after.account.storage.stacks[drop.itemId] ?? 0
      const pieces = Object.values(after.account.storage.pieces).filter((piece) => piece.itemId === drop.itemId).length
      expect(stored + pieces).toBeGreaterThanOrEqual(drop.amount)
    }
    // What each kept: its share, less what each death took afterwards.
    for (const id of ['c1', 'c2'] as const) {
      const share = exp.find((e) => e.characterId === id)?.base ?? 0
      const lost = of(events, 'expLoss').filter((e) => e.characterId === id).reduce((sum, e) => sum + e.base, 0)
      expect(lost).toBeGreaterThan(0)
      expect(characterIn(after, id).baseExp).toBe(before[id] + share - lost)
    }
  })

  it('a level-30 member with 30 base exp is paid 100 at the kill and then loses 79 at its death: 51', () => {
    let state = partyOf({ ...KNIGHT, baseLevel: 30, stats: { str: 20, agi: 10, vit: 10 }, gear: ['Knife'] })
    state = withChanges(state, 'c1', { baseExp: 30 })
    // The Zombie gives 50 base exp at the real rate; at 200% it gives 100.
    state = { ...state, settings: { ...state.settings, expRate: 200 } }
    state = inFight(state, [{ mobId: ZOMBIE, hp: 1 }, { mobId: BAPHOMET }])
    // 1% of the 7,995 the level needs (exp.json, Knight level 30).
    expect(data.expTable('Knight', 'base')?.exp[29]).toBe(7_995)

    const { state: after, events } = untilFightEnds(state)
    expect(of(events, 'exp')[0]).toMatchObject({ characterId: 'c1', base: 100, atMs: deathOf(events, 'm1')?.atMs })
    expect(of(events, 'expLoss')[0]).toMatchObject({ characterId: 'c1', base: 79, atMs: deathOf(events, 'c1')?.atMs })
    expect(characterIn(after, 'c1').baseExp).toBe(51)
  })

  it('a base level up in the middle of a fight works the live fighter out again and heals it fully (pc.cpp:8276-8277)', () => {
    let state = partyOf(KNIGHT)
    const need = data.expTable('Knight', 'base')?.exp[KNIGHT.baseLevel - 1] ?? 0
    state = withChanges(state, 'c1', { baseExp: need - 1, statPoints: 0, buildPlan: { stats: [{ stat: 'vit', upTo: 99 }], skills: [] } })
    state = inFight(state, [{ mobId: PORING, hp: 1 }, { mobId: PORING }])
    const enc = state.parties.p1?.encounter
    if (enc === null || enc === undefined) throw new Error('no fight')
    // The knight is hurt before the kill.
    const knight = enc.players[0] as Combatant
    knight.hp = 10
    knight.sp = 1
    const draft = openDraft(state)
    const world = worldOver(draft, data)
    const events: GameEvent[] = []
    const rng = createRng(1)
    const working = openEncounter(enc)
    while (of(events, 'levelUp').length === 0 && of(events, 'encounterEnd').length === 0) {
      if (takeNextAction(working, rng, data, events, 'p1', world) !== 'ongoing') break
    }
    expect(of(events, 'levelUp')[0]).toMatchObject({ characterId: 'c1', baseLevel: KNIGHT.baseLevel + 1 })
    const character = characterIn(draft.state, 'c1')
    expect(character.stats.vit).toBeGreaterThan(KNIGHT.stats?.vit ?? 0)
    const fresh = playerFighter(character, draft.state, data)
    const live = working.players[0] as Combatant
    expect(live.stats.vit).toBe(fresh.stats.vit)
    expect(live.maxHp).toBe(fresh.maxHp)
    expect(live.maxHp).toBeGreaterThan(knight.maxHp)
    expect(live.hp).toBe(live.maxHp)
    expect(live.sp).toBe(live.maxSp)
  })

  it('no double payment: a save read back in the middle of a fight after a kill ends the same as one long run', () => {
    const state = inFight(partyOf(KNIGHT, { ...KNIGHT, name: 'Second' }), [{ mobId: PORING, hp: 1 }, { mobId: PORING }, { mobId: PORING }])
    const one = advance(state, data, 120_000)
    const killedAt = deathOf(one.events, 'm1')?.atMs ?? 0
    expect(of(one.events, 'encounterEnd')[0]?.atMs).toBeGreaterThan(killedAt)

    const first = advance(state, data, killedAt - state.clockMs + 1)
    expect(first.state.parties.p1?.encounter?.monsters[0]?.hp).toBe(0)
    const parsed = parseSave(serializeSave(first.state))
    if ('error' in parsed) throw new Error(parsed.detail)
    const rest = advance(parsed.state, data, 120_000 - (killedAt - state.clockMs + 1))
    expect(rest.state).toEqual(one.state)
    expect([...first.events, ...rest.events]).toEqual(one.events)
    // One exp event per member and kill of the first fight, all at the kills.
    const end = of(one.events, 'encounterEnd')[0]?.atMs ?? 0
    const kills = of(one.events, 'death').filter((e) => e.id.startsWith('m') && e.atMs <= end)
    const paid = of(one.events, 'exp').filter((e) => e.atMs <= end)
    expect(paid).toHaveLength(kills.length * 2)
    for (const e of paid) expect(kills.map((k) => k.atMs)).toContain(e.atMs)
  })

  it('an old save taken mid-fight with a kill not paid yet is paid that kill at the end of a won fight', () => {
    const state = inFight(partyOf(KNIGHT), [{ mobId: PORING, hp: 0 }, { mobId: PORING }])
    const party = state.parties.p1
    const enc = party?.encounter
    if (party === undefined || enc === null || enc === undefined) throw new Error('no fight')
    // The old engine paid at the end: m1 died before the save, its damage is recorded, nothing was paid.
    const old = { ...enc, damageBy: { ...enc.damageBy, m1: { c1: 50 } } }
    delete old.next.m1
    const saved = parseSave(serializeSave({ ...state, parties: { ...state.parties, p1: { ...party, encounter: old } } }))
    if ('error' in saved) throw new Error(saved.detail)

    const { events } = advance(saved.state, data, 120_000)
    const end = of(events, 'encounterEnd')[0]
    expect(end?.result).toBe('playersWon')
    const m2At = deathOf(events, 'm2')?.atMs
    const exp = of(events, 'exp').filter((e) => e.atMs <= (end?.atMs ?? 0))
    // m2 at its death, then the old kill m1 at the end of the fight; never twice.
    expect(exp.map((e) => e.atMs)).toEqual([m2At, end?.atMs])
    expect(exp.map((e) => e.base)).toEqual([2, 2])
  })
})

describe('a party in the game loop', () => {
  it('shares the exp of each kill between the living members, by the reference rule', () => {
    const state = farmAt(partyOf(KNIGHT, { ...KNIGHT, name: 'Second' }), data, 'prt_fild08')
    const { events } = advance(state, data, 120_000)
    const firstEnd = of(events, 'encounterEnd').find((e) => e.result === 'playersWon')
    expect(firstEnd).toBeDefined()
    const exp = of(events, 'exp').filter((e) => e.atMs === firstEnd?.atMs)
    expect(exp.map((e) => e.characterId)).toEqual(['c1', 'c2'])
    expect(exp[0]?.base).toBe(exp[1]?.base)
  })

  it('a member who died stays down with no exp, and stands up at 1 HP at the next rest; no fight until all are full', () => {
    let state = partyOf(KNIGHT, { ...KNIGHT, name: 'Second' })
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('sit', { kind: 'always' }, { kind: 'sit' })] })
    state = withChanges(state, 'c1', { sp: 0 })
    state = withChanges(state, 'c2', { hp: 0 })
    state = farmAt(state, data, 'prt_fild08')

    const { events, state: after } = advance(state, data, 300_000)
    const firstEnd = of(events, 'encounterEnd')[0]
    expect(firstEnd?.result).toBe('playersWon')
    // The dead member got nothing from the first fight.
    expect(of(events, 'exp').filter((e) => e.characterId === 'c2' && e.atMs <= (firstEnd?.atMs ?? 0))).toEqual([])
    const stood = of(events, 'revived')[0]
    expect(stood).toMatchObject({ characterId: 'c2', atMs: firstEnd?.atMs, hp: 1 })
    expect(of(events, 'sat').filter((e) => e.atMs === firstEnd?.atMs).map((e) => e.characterId)).toEqual(['c1', 'c2'])
    // The next fight starts only once both stood up, full.
    const stoodUp = of(events, 'stood')
    const nextStart = of(events, 'encounterStart')[1]
    expect(stoodUp.map((e) => e.characterId)).toEqual(expect.arrayContaining(['c1', 'c2']))
    expect(nextStart?.atMs).toBeGreaterThanOrEqual(stoodUp[0]?.atMs ?? Infinity)
    const max = playerFighter(characterIn(after, 'c2'), after, data)
    expect(stoodUp.find((e) => e.characterId === 'c2')?.hp).toBe(max.maxHp)
  })

  it('a save taken mid-fight keeps the monsters\' targets and the new rules, and reads back the same', () => {
    let state = partyOf(ACOLYTE, KNIGHT)
    state = play(state, data, {
      kind: 'setSkillRules',
      characterId: 'c1',
      rules: [
        rule('h', { kind: 'allyHpBelow', percent: 50 }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10, target: 'ally' }),
        rule('l', { kind: 'allyDead' }, { kind: 'item', itemId: LEAF, target: 'ally' })
      ]
    })
    state = farmAt(state, data, 'prt_fild08')
    for (let at = 0; state.parties.p1?.encounter === null && at < 60_000; at += 500) state = advance(state, data, 500).state
    // Both fight from one cell and the knight's first blow lands first (`initialTarget`): the monster goes for it.
    const enc = state.parties.p1?.encounter
    expect(enc?.players.map((p) => p.attackRangeCells)).toEqual([1, 1])
    expect(enc?.next.c2).toBeLessThan(enc?.next.c1 ?? 0)
    expect(enc?.monsters[0]?.targetId).toBe('c2')
    const parsed = parseSave(serializeSave(state))
    if ('error' in parsed) throw new Error(parsed.detail)
    expect(parsed.state).toEqual(state)
  })

  it('Review Focus 2: re-equipping a member through `equip` during a fight changes its next attack', () => {
    let state = partyOf(KNIGHT, { ...SWORDMAN, gear: ['Knife'] })
    state = play(state, data, { kind: 'debugGiveItem', itemId: itemId(data, 'Blade_') })
    state = farmAt(state, data, 'prt_fild08')
    let at = 0
    while (state.parties.p1?.encounter === null || state.parties.p1?.encounter === undefined) {
      state = advance(state, data, 500).state
      if ((at += 500) > 60_000) throw new Error('no fight began')
    }
    const before = state.parties.p1?.encounter?.players.find((p) => p.id === 'c2')
    expect(before?.weapon.type).toBe('Dagger')

    // Equipping works the fighter in the running fight out again. (It would also clear the party's measured
    // rates; there are none before stage 4 Task 6.)
    const blade = pieceOf(state, data, 'Blade_')
    state = play(state, data, { kind: 'equip', characterId: 'c2', pieceId: blade.id })
    const after = state.parties.p1?.encounter?.players.find((p) => p.id === 'c2')
    expect(after?.weapon.type).toBe(data.itemByName('Blade_')?.weaponType)
    expect(after?.weapon.atk).toBeGreaterThan(before?.weapon.atk ?? Infinity)
    expect(after?.weapon.atk).toBe(playerFighter(characterIn(state, 'c2'), state, data).weapon.atk)
    expect(state.parties.p1?.members).toEqual(['c1', 'c2'])
    // Every member id of the party is a character of the party.
    for (const id of state.parties.p1?.members ?? []) expect(characterIn(state, id).partyId).toBe('p1')
  })
})
