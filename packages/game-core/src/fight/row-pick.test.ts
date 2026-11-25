import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { addCharacter, characterIn, debugGame, play } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import { playerFighter } from '../engine/fighter.ts'
import { startEncounter } from './encounter.ts'
import { monsterOf } from './test-kit.ts'
import { chooseTurn, copySkillRule, skillRulesProblem } from '../rules/skill-rules.ts'
import { skillProblem } from '../skills/pipeline.ts'
import { SKILL } from '../skills/ids.ts'
import type { Combatant, Encounter, GameState, SkillRule } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { allyPicked, enemyPicked, tankOf } from './row-pick.ts'

const data = loadTestData()
const PORING = 1002
const HEAL = SKILL.AL_HEAL
const BLESSING = SKILL.AL_BLESSING
const PRIEST: Build = { job: 'Priest', baseLevel: 60, jobLevel: 40, stats: { int: 60, dex: 30 } }
const KNIGHT: Build = { job: 'Knight', baseLevel: 60, jobLevel: 40, stats: { str: 60, vit: 30 } }
const HUNTER: Build = { job: 'Hunter', baseLevel: 60, jobLevel: 40, stats: { dex: 60, agi: 30 } }
const rule = (id: string, when: SkillRule['when'], then: SkillRule['then']): SkillRule => ({ id, when, then })

/** Party `p1`: c1 a Priest knowing Heal and Blessing 10, then the other builds; c1 and c2 stand in front, c3 behind. */
function partyOf(...builds: Build[]): GameState {
  let state = debugGame()
  for (const build of builds) {
    const added = addCharacter(state, data, build)
    state = added.state
    if (added.id !== 'c1') state = play(state, data, { kind: 'assignToParty', characterId: added.id, partyId: 'p1' })
  }
  const c1 = characterIn(state, 'c1')
  return { ...state, characters: { ...state.characters, c1: { ...c1, skills: { ...c1.skills, [HEAL]: 10, [BLESSING]: 10 } } } }
}

function reach(fighter: Combatant, cells: number): void {
  fighter.attackRangeCells = cells
  fighter.engageRangeCells = cells
}

/** A fight of the party against `count` Porings; c3 has the reach of a bow, the rest of a melee weapon. */
function fightOf(state: GameState, count = 2): Encounter {
  const players: Combatant[] = (state.parties.p1?.members ?? []).map((id) => playerFighter(characterIn(state, id), state, data))
  const monsters = Array.from({ length: count }, (_, i) => monsterOf(data, PORING, `m${i + 1}`))
  const enc = startEncounter(players, monsters, state.clockMs, data)
  for (const fighter of enc.players) reach(fighter, fighter.id === 'c3' ? tuning.frontLineMaxCells + 6 : 1)
  for (const monster of enc.monsters) reach(monster, 1)
  return enc
}

describe('Tank, Front row and Back row picks (stage 5 Task 13)', () => {
  it('the tank is the member most monsters go for, else the first front-row member', () => {
    const enc = fightOf(partyOf(PRIEST, KNIGHT, HUNTER))
    for (const monster of enc.monsters) monster.targetId = null
    expect(tankOf(enc)?.id).toBe('c1')
    enc.monsters[0]!.targetId = 'c3'
    expect(tankOf(enc)?.id).toBe('c3')
    enc.monsters[1]!.targetId = 'c2'
    // A tie goes to party order.
    expect(tankOf(enc)?.id).toBe('c2')
    enc.monsters[0]!.targetId = 'c2'
    expect(tankOf(enc)?.id).toBe('c2')
    enc.players[1]!.hp = 0
    for (const monster of enc.monsters) monster.targetId = null
    expect(tankOf(enc)?.id).toBe('c1')
  })

  it('a Blessing rule with the tank pick goes at the tank, and does not apply once the tank has it', () => {
    let state = partyOf(PRIEST, KNIGHT, HUNTER)
    const then: SkillRule['then'] = { kind: 'skill', skillId: BLESSING, level: 10, target: 'ally', pick: 'tank' }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('b', { kind: 'allyLacksStatus', status: 'Blessing' }, then)] })
    const enc = fightOf(state)
    for (const monster of enc.monsters) monster.targetId = 'c2'
    const priest = enc.players[0]!
    expect(chooseTurn(characterIn(state, 'c1'), priest, enc, data)).toEqual({ action: then, allyId: 'c2' })
    enc.players[1]!.statuses = { ...enc.players[1]!.statuses, Blessing: { endsAtMs: enc.nowMs + 60_000, level: 10, sourceId: 'c1', vals: [], nextTickAtMs: null } }
    // c3 still lacks Blessing, but it is not the tank.
    expect(chooseTurn(characterIn(state, 'c1'), priest, enc, data)).toEqual({ action: { kind: 'attack' }, allyId: null })
  })

  it('a Heal rule with the back-row pick heals the lowest back-row ally, not the lowest of all', () => {
    let state = partyOf(PRIEST, KNIGHT, HUNTER)
    const then: SkillRule['then'] = { kind: 'skill', skillId: HEAL, level: 10, target: 'ally', pick: 'backRow' }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('h', { kind: 'allyHpBelow', percent: 90 }, then)] })
    const enc = fightOf(state)
    enc.players[1]!.hp = 1
    enc.players[2]!.hp = Math.trunc(enc.players[2]!.maxHp / 2)
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data).allyId).toBe('c3')
    const front = { ...then, pick: 'frontRow' as const }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('h', { kind: 'allyHpBelow', percent: 90 }, front)] })
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data).allyId).toBe('c2')
    expect(allyPicked('backRow', enc.players[2]!, enc)).toBe(true)
    expect(allyPicked('backRow', enc.players[1]!, enc)).toBe(false)
  })

  it('an enemy aim with a row pick goes at a monster of that row; an empty row means no target', () => {
    const state = partyOf(PRIEST, KNIGHT)
    const enc = fightOf(state)
    const priest = enc.players[0]!
    reach(enc.monsters[1]!, tuning.frontLineMaxCells + 6)
    const usual = (): Combatant | null => enc.monsters[0]!
    expect(enemyPicked(undefined, enc, priest, false, data, usual)?.id).toBe('m1')
    expect(enemyPicked('tank', enc, priest, false, data, usual)?.id).toBe('m1')
    expect(enemyPicked('frontRow', enc, priest, false, data, usual)?.id).toBe('m1')
    expect(enemyPicked('backRow', enc, priest, false, data, usual)?.id).toBe('m2')
    reach(enc.monsters[1]!, 1)
    expect(enemyPicked('backRow', enc, priest, false, data, usual)).toBeNull()
    // Heal against Undead aimed at the back row: no back-row monster, so the skill has no target.
    const heal = { kind: 'skill' as const, skillId: HEAL, level: 10, target: 'enemy' as const, pick: 'backRow' as const }
    expect(skillProblem(characterIn(state, 'c1'), priest, heal, enc, data, 0)).toBe('noTarget')
  })

  it('a pick is checked, kept by setSkillRules and dropped when unknown', () => {
    const then = { kind: 'skill' as const, skillId: HEAL, level: 10, target: 'ally' as const, pick: 'frontRow' as const }
    expect(skillRulesProblem([rule('a', { kind: 'always' }, then)])).toBeNull()
    expect(skillRulesProblem([rule('a', { kind: 'always' }, { ...then, pick: 'middle' } as never)])).toMatch(/pick/)
    // The tank is an ally; a row needs to know whose row it is.
    expect(skillRulesProblem([rule('a', { kind: 'always' }, { ...then, pick: 'tank', target: 'enemy' })])).toMatch(/tank pick/)
    expect(skillRulesProblem([rule('a', { kind: 'always' }, { kind: 'skill', skillId: HEAL, level: 10, pick: 'backRow' })])).toMatch(/backRow pick/)
    expect(skillRulesProblem([rule('a', { kind: 'always' }, { ...then, target: 'enemy' })])).toBeNull()
    expect(copySkillRule(rule('a', { kind: 'always' }, then)).then).toEqual(then)
    const state = play(partyOf(PRIEST), data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('a', { kind: 'always' }, then)] })
    expect(characterIn(state, 'c1').skillRules[0]!.then).toEqual(then)
  })
})
