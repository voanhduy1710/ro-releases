import { applyCommand, createNewGame, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { actionText, expBarText, memberView } from './member-view.ts'
import { type Scene, emptyScene } from './scene-model.ts'

const data = getGameData()

function newGame(): GameState {
  const made = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } })
  return made.state
}
const state = newGame()
const character = state.characters.c1!
const party = (activity: GameState['parties'][string]['activity']) => ({ ...state.parties.p1!, activity })
const fightScene = (over: Partial<Scene> = {}): Scene => ({
  ...emptyScene('p1'),
  monsters: [{ id: 'm1', mobId: 1002, hp: 10, maxHp: 50, pose: null, removeAtMs: null }],
  ...over
})

describe('actionText', () => {
  it('says what the party is doing between fights', () => {
    const scene = emptyScene('p1')
    expect(actionText(character, party({ kind: 'resting', sinceMs: 0, nextTickAtMs: 1 }), scene, data, 0)).toBe('Resting')
    expect(actionText(character, party({ kind: 'travelling', route: ['x'], arriveAtMs: 1, to: 'map' }), scene, data, 0)).toBe('Travelling')
    expect(actionText(character, party({ kind: 'fighting', nextEncounterAtMs: 5 }), scene, data, 0)).toBe('Looking for monsters')
  })

  it('names the monster being fought and the skill being cast', () => {
    const fighting = party({ kind: 'fighting', nextEncounterAtMs: null })
    expect(actionText(character, fighting, fightScene(), data, 0)).toBe('Attacking Poring')
    const casting = fightScene({
      members: { c1: { id: 'c1', hp: null, sp: null, pose: { group: 'cast', startedAtMs: 0, durationMs: 700, untilMs: 700 }, targetId: 'm1', skillId: 19, dead: false } }
    })
    expect(actionText(character, fighting, casting, data, 100)).toBe('Casting Fire Bolt')
  })

  it('says a member who joined during the fight waits for the next one', () => {
    const encounter = { players: [{ id: 'c2' }] } as unknown as NonNullable<GameState['parties'][string]['encounter']>
    const fighting = { ...party({ kind: 'fighting', nextEncounterAtMs: null }), encounter }
    expect(actionText(character, fighting, fightScene(), data, 0)).toBe('Joins the next fight')
    expect(actionText({ ...character, hp: 0 }, fighting, fightScene(), data, 0)).toBe('Defeated')
    const among = { players: [{ id: 'c1' }] } as unknown as typeof encounter
    expect(actionText(character, { ...fighting, encounter: among }, fightScene(), data, 0)).toBe('Attacking Poring')
  })

  it('says defeated for a fallen member', () => {
    const dead = fightScene({ members: { c1: { id: 'c1', hp: 0, sp: 0, pose: null, targetId: null, skillId: null, dead: true } } })
    expect(actionText(character, party({ kind: 'fighting', nextEncounterAtMs: null }), dead, data, 0)).toBe('Defeated')
  })
})

describe('memberView', () => {
  it('takes HP from the scene while a fight runs and from the character otherwise', () => {
    const maxima = { maxHp: 100, maxSp: 20 }
    expect(memberView(character, maxima, party({ kind: 'idle' }), emptyScene('p1'), data, 0)).toMatchObject({ name: 'Aldric', jobText: 'Novice Lv 1', hp: character.hp, maxHp: 100 })
    const hurt = fightScene({ members: { c1: { id: 'c1', hp: 12, sp: 3, pose: null, targetId: null, skillId: null, dead: false } } })
    expect(memberView(character, maxima, party({ kind: 'fighting', nextEncounterAtMs: null }), hurt, data, 0)).toMatchObject({ hp: 12, sp: 3 })
  })
})

describe('expBarText', () => {
  it('shows exp, the need and the floored percent with thousands grouping', () => {
    expect(expBarText(540, 1420)).toBe('540 / 1,420 · 38%')
    expect(expBarText(0, 100)).toBe('0 / 100 · 0%')
    expect(expBarText(999, 1000)).toBe('999 / 1,000 · 99%')
  })
  it('says MAX at the highest level', () => {
    expect(expBarText(5000, 0)).toBe('MAX')
  })
})
