import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { addCharacter, characterIn, debugGame, play } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import { playerFighter } from '../engine/fighter.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import { aimOf, skillProblem } from '../skills/pipeline.ts'
import type { Combatant, GameState, SkillRule } from '../state/types.ts'
import { chooseTurn } from './skill-rules.ts'

const data = loadTestData()
const PORING = 1002
const DEVOTION = 255
const PROVIDENCE = 256
const rule = (id: string, when: SkillRule['when'], then: SkillRule['then']): SkillRule => ({ id, when, then })

const CRUSADER: Build = { job: 'Crusader', baseLevel: 70, jobLevel: 40, stats: { vit: 50, int: 30 }, gear: ['Blade_'] }
const WIZARD: Build = { job: 'Wizard', baseLevel: 65, jobLevel: 40, stats: { int: 60, dex: 40 } }
const PALADIN: Build = { job: 'Paladin', baseLevel: 70, jobLevel: 40, stats: { vit: 50 } }

/** A party `p1` of these builds (`c1`, `c2` … in order), the first knowing Devotion and Providence. */
function partyOf(...builds: Build[]): GameState {
  let state = debugGame()
  for (const build of builds) {
    const added = addCharacter(state, data, build)
    state = added.state
    if (added.id !== 'c1') state = play(state, data, { kind: 'assignToParty', characterId: added.id, partyId: 'p1' })
  }
  const c1 = characterIn(state, 'c1')
  return { ...state, characters: { ...state.characters, c1: { ...c1, skills: { ...c1.skills, [DEVOTION]: 5, [PROVIDENCE]: 5 } } } }
}

function fightOf(state: GameState) {
  const players: Combatant[] = (state.parties.p1?.members ?? []).map((id) => playerFighter(characterIn(state, id), state, data))
  return startEncounter(players, [monsterOf(data, PORING, 'm1')], state.clockMs, data)
}

describe('Devotion and Providence go at an ally (stage 4 ally targeting)', () => {
  it('aims a NoTargetSelf support skill at an ally by default and never at its user (unit.cpp:2214-2215)', () => {
    const devotion = data.skill(DEVOTION)!
    expect(devotion.flags).toContain('NoTargetSelf')
    expect(aimOf(devotion, { kind: 'skill', skillId: DEVOTION, level: 5 })).toBe('ally')
    const state = partyOf(CRUSADER, WIZARD)
    const enc = fightOf(state)
    const crusader = enc.players[0]!
    const action = { kind: 'skill' as const, skillId: DEVOTION, level: 5 }
    expect(skillProblem(characterIn(state, 'c1'), crusader, action, enc, data, 0, 'c1')).toBe('wrongTarget')
    expect(skillProblem(characterIn(state, 'c1'), crusader, action, enc, data, 0, 'c2')).toBeNull()
  })

  it('a plain "always" Devotion rule picks the Wizard, not the Crusader itself', () => {
    let state = partyOf(CRUSADER, WIZARD)
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('d', { kind: 'always' }, { kind: 'skill', skillId: DEVOTION, level: 5 })] })
    const enc = fightOf(state)
    // The Crusader has the lowest HP share: it would be the "lowest ally" without the NoTargetSelf filter.
    enc.players[0]!.hp = 1
    const turn = chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data)
    expect(turn).toEqual({ action: { kind: 'skill', skillId: DEVOTION, level: 5, target: 'ally' }, allyId: 'c2' })
  })

  it('an allyLacksStatus Providence rule passes over a Paladin (resistantsouls.cpp:18-26) and finds the Wizard', () => {
    let state = partyOf(CRUSADER, PALADIN, WIZARD)
    const when: SkillRule['when'] = { kind: 'allyLacksStatus', status: 'Providence' }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('p', when, { kind: 'skill', skillId: PROVIDENCE, level: 5 })] })
    const enc = fightOf(state)
    const turn = chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data)
    expect(turn.allyId).toBe('c3')
    expect(turn.action).toMatchObject({ kind: 'skill', skillId: PROVIDENCE, target: 'ally' })
  })

  it('with only Crusaders in the party the rule does not apply and the Crusader attacks', () => {
    let state = partyOf(CRUSADER, PALADIN)
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('p', { kind: 'always' }, { kind: 'skill', skillId: PROVIDENCE, level: 5 })] })
    const enc = fightOf(state)
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data)).toEqual({ action: { kind: 'attack' }, allyId: null })
  })

  it('an allyDead Resurrection rule goes at the fallen ally (resurrection.cpp:13-56), and nobody else', () => {
    const RESURRECTION = 54
    const PRIEST: Build = { job: 'Priest', baseLevel: 70, jobLevel: 40, stats: { int: 60, dex: 40 } }
    let state = partyOf(PRIEST, WIZARD, CRUSADER)
    const c1 = characterIn(state, 'c1')
    // Resurrection needs a Blue Gemstone (skill_db ItemCost).
    state = { ...state, characters: { ...state.characters, c1: { ...c1, carried: { 717: 5 }, skills: { ...c1.skills, [RESURRECTION]: 4 } } } }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('r', { kind: 'allyDead' }, { kind: 'skill', skillId: RESURRECTION, level: 4 })] })
    const enc = fightOf(state)
    const priest = enc.players[0]!
    const action = { kind: 'skill' as const, skillId: RESURRECTION, level: 4 }
    expect(chooseTurn(characterIn(state, 'c1'), priest, enc, data)).toEqual({ action: { kind: 'attack' }, allyId: null })
    enc.players[2]!.hp = 0
    const turn = chooseTurn(characterIn(state, 'c1'), priest, enc, data)
    expect(turn).toEqual({ action: { ...action, target: 'ally' }, allyId: 'c3' })
    // A living ally is no target for it.
    expect(skillProblem(characterIn(state, 'c1'), priest, { ...action, target: 'ally' }, enc, data, 0, 'c2')).toBe('wrongTarget')
  })

  it('Devotion passes over an ally devoted by someone else, and new allies once its slots are full (sacrifice.cpp:30-53)', () => {
    let state = partyOf(CRUSADER, WIZARD, WIZARD)
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('d', { kind: 'always' }, { kind: 'skill', skillId: DEVOTION, level: 1 })] })
    const enc = fightOf(state)
    enc.players[1]!.hp = 1
    const devoted = { endsAtMs: 99_999, level: 1, sourceId: 'someone', vals: [], nextTickAtMs: null }
    // c2 is someone else's: the rule goes at c3.
    enc.players[1]!.statuses = { Devotion: devoted }
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data).allyId).toBe('c3')
    // c2 is the Crusader's own, filling its one slot at level 1: c2 may be cast again, c3 may not.
    enc.players[1]!.statuses = { Devotion: { ...devoted, sourceId: 'c1' } }
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data).allyId).toBe('c2')
    const action = { kind: 'skill' as const, skillId: DEVOTION, level: 1, target: 'ally' as const }
    expect(skillProblem(characterIn(state, 'c1'), enc.players[0]!, action, enc, data, 0, 'c3')).toBe('wrongTarget')
  })

  it('a Resurrection rule with no ally condition goes at the dead ally', () => {
    const RESURRECTION = 54
    const PRIEST: Build = { job: 'Priest', baseLevel: 70, jobLevel: 40, stats: { int: 60, dex: 40 } }
    let state = partyOf(PRIEST, WIZARD, CRUSADER)
    const c1 = characterIn(state, 'c1')
    state = { ...state, characters: { ...state.characters, c1: { ...c1, carried: { 717: 5 }, skills: { ...c1.skills, [RESURRECTION]: 4 } } } }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('r', { kind: 'always' }, { kind: 'skill', skillId: RESURRECTION, level: 4, target: 'ally' })] })
    const enc = fightOf(state)
    enc.players[2]!.hp = 0
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data)).toEqual({ action: { kind: 'skill', skillId: RESURRECTION, level: 4, target: 'ally' }, allyId: 'c3' })
  })
})
