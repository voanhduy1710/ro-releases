import { applyCommand, createNewGame, type Encounter, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { actionText, downMembers, expBarText, isDown, memberView } from './member-view.ts'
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
      members: { c1: { id: 'c1', hp: null, sp: null, pose: { group: 'cast', startedAtMs: 0, durationMs: 700, untilMs: 700 }, targetId: 'm1', skillId: 19 } }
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

  it('says defeated for a fallen member: in the fight, between fights, and whatever the scene still remembers', () => {
    const fighting = party({ kind: 'fighting', nextEncounterAtMs: null })
    const fallen = { ...character, hp: 0 }
    const inFight = { ...fighting, encounter: { players: [{ id: 'c1', hp: 0 }] } as unknown as Encounter }
    expect(actionText(character, inFight, fightScene(), data, 0)).toBe('Defeated')
    expect(actionText(fallen, fighting, emptyScene('p1'), data, 0)).toBe('Defeated')
    const casting = fightScene({ members: { c1: { id: 'c1', hp: 40, sp: 3, pose: { group: 'cast', startedAtMs: 0, durationMs: 700, untilMs: 700 }, targetId: 'm1', skillId: 19 } } })
    expect(actionText(fallen, fighting, casting, data, 100)).toBe('Defeated')
    expect(actionText(fallen, party({ kind: 'idle' }), emptyScene('p1'), data, 0)).toBe('Defeated')
  })
})

describe('isDown: the one answer for the picture, the bar and the text', () => {
  const fighting = party({ kind: 'fighting', nextEncounterAtMs: null })
  const among = (hp: number) => ({ ...fighting, encounter: { players: [{ id: 'c1', hp }] } as unknown as Encounter })
  const fallen = { ...character, hp: 0 }

  it('asks the running fight first, then the character', () => {
    expect(isDown(character, among(0))).toBe(true)
    expect(isDown(fallen, among(35))).toBe(false)
    expect(isDown(fallen, fighting)).toBe(true)
    expect(isDown(character, fighting)).toBe(false)
    const joining = { ...fighting, encounter: { players: [{ id: 'c2', hp: 9 }] } as unknown as Encounter }
    expect(isDown(fallen, joining)).toBe(true)
  })

  it('has everyone on their feet on the road only: in town a fallen member is down until it is healed', () => {
    expect(isDown(fallen, party({ kind: 'restocking', doneAtMs: 10_000 }))).toBe(true)
    expect(isDown(fallen, party({ kind: 'travelling', route: ['x'], arriveAtMs: 1, to: 'map' }))).toBe(false)
    expect(isDown(fallen, party({ kind: 'idle' }))).toBe(true)
    expect(isDown(fallen, party({ kind: 'resting', sinceMs: 0, nextTickAtMs: 1 }))).toBe(true)
  })

  it('lists who is down in a party', () => {
    const three = { ...fighting, members: ['c1', 'c2', 'gone'] }
    expect(downMembers(three, { c1: character, c2: { ...fallen, id: 'c2' } })).toBe('c2')
    expect(downMembers(three, { c1: fallen, c2: { ...fallen, id: 'c2' } })).toBe('c1,c2')
  })
})

describe('memberView', () => {
  it('shows no HP for a member who is down and the real HP for one who is up, whatever the scene remembers', () => {
    const maxima = { maxHp: 100, maxSp: 20 }
    const fighting = party({ kind: 'fighting', nextEncounterAtMs: null })
    const remembers = (hp: number) => fightScene({ members: { c1: { id: 'c1', hp, sp: 3, pose: null, targetId: null, skillId: null } } })
    expect(memberView({ ...character, hp: 0 }, maxima, fighting, remembers(12), data, 0)).toMatchObject({ hp: 0, action: 'Defeated' })
    expect(memberView({ ...character, hp: 30 }, maxima, fighting, remembers(0), data, 0)).toMatchObject({ hp: 30, action: 'Attacking Poring' })
  })

  it('takes HP from the scene while a fight runs and from the character otherwise', () => {
    const maxima = { maxHp: 100, maxSp: 20 }
    expect(memberView(character, maxima, party({ kind: 'idle' }), emptyScene('p1'), data, 0)).toMatchObject({ name: 'Aldric', jobText: 'Novice Lv 1', hp: character.hp, maxHp: 100 })
    const hurt = fightScene({ members: { c1: { id: 'c1', hp: 12, sp: 3, pose: null, targetId: null, skillId: null } } })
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
