import { applyCommand, createNewGame, type Character, type GameState, type Party } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { goalOf } from './goal-view.ts'

const data = getGameData()
const start: GameState = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state
const placeName = (map: string) => `Place ${map}`

/** A Novice who has done everything rule 1-4 ask, with the given changes; the party is the one it stands in. */
function setUp(changes: Partial<Character>, account: Partial<GameState['account']> = {}): { state: GameState; party: Party } {
  const base = start.characters.c1!
  const character: Character = { ...base, statPoints: 0, skillPoints: 0, jobLevel: 10, skills: { ...base.skills, 1: 9 }, ...changes }
  const party: Party = { ...Object.values(start.parties)[0]!, members: ['c1'] }
  const state: GameState = { ...start, characters: { c1: character }, parties: { [party.id]: party }, account: { ...start.account, ...account } }
  return { state, party }
}

describe('goalOf', () => {
  it('asks first to spend status points', () => {
    const { state, party } = setUp({ statPoints: 81, skillPoints: 6, jobLevel: 3 })
    expect(goalOf(state, data, party, placeName)).toEqual({
      key: 'statPoints', text: 'Spend 81 status points', progress: null, target: { tab: 'character', sub: 'status', characterId: 'c1' }
    })
  })

  it('then to learn skills with the skill points left', () => {
    const { state, party } = setUp({ skillPoints: 6, jobLevel: 3 })
    expect(goalOf(state, data, party, placeName)).toEqual({
      key: 'skillPoints', text: 'Learn skills (6 points)', progress: null, target: { tab: 'character', sub: 'skills', characterId: 'c1' }
    })
  })

  it('then for a Novice to reach job level 10', () => {
    const { state, party } = setUp({ jobLevel: 7 })
    expect(goalOf(state, data, party, placeName)).toMatchObject({ key: 'jobLevel', text: 'Reach job level 10', progress: '7 / 10' })
  })

  it('then to learn Basic Skill 9', () => {
    const { state, party } = setUp({ skills: { 1: 4 } })
    expect(goalOf(state, data, party, placeName)).toEqual({
      key: 'basicSkill', text: 'Learn Basic Skill 9', progress: null, target: { tab: 'character', sub: 'skills', characterId: 'c1' }
    })
  })

  it('then to collect the hand-in item the chosen job still lacks', () => {
    const storage = { ...start.account.storage, stacks: { 1068: 6 } }
    const { state, party } = setUp({ jobGoal: 'Archer' }, { storage })
    expect(goalOf(state, data, party, placeName)).toEqual({
      key: 'handIn', text: 'Collect 7 more Barren Trunk', progress: '6 / 13', target: { sheet: 'map' }
    })
  })

  it('a Novice with no job chosen is sent to choose one', () => {
    const { state, party } = setUp({})
    expect(goalOf(state, data, party, placeName)).toEqual({
      key: 'chooseJob', text: 'Choose a job in town', progress: null, target: { tab: 'character', sub: 'status', characterId: 'c1' }
    })
  })

  it('otherwise points at the next base level, with the share of exp gathered', () => {
    const needed = data.expTable('Swordman', 'base')!.exp[19]!
    const { state, party } = setUp({ job: 'Swordman', baseLevel: 20, jobLevel: 12, skills: {}, baseExp: Math.floor(needed * 0.385) })
    expect(goalOf(state, data, party, placeName)).toEqual({
      key: 'baseLevel', text: 'Reach base level 21', progress: '38%', target: { sheet: 'map' }
    })
  })

  it('reads the leader: the first member', () => {
    const { state, party } = setUp({})
    const second = { ...state.characters.c1!, id: 'c2', statPoints: 5 }
    const both = { ...state, characters: { ...state.characters, c2: second } }
    expect(goalOf(both, data, { ...party, members: ['c2', 'c1'] }, placeName)?.target).toEqual({ tab: 'character', sub: 'status', characterId: 'c2' })
  })

  it('has no goal for an empty party', () => {
    const { state, party } = setUp({})
    expect(goalOf(state, data, { ...party, members: [] }, placeName)).toBeNull()
  })
})
