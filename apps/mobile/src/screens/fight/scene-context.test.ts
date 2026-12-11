import { applyCommand, createNewGame, SKILL, type Character, type GameState } from '@ro-idle/game-core'
import { describe, expect, it, vi } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
vi.mock('../../data/asset-index.ts', () => ({ assetIndex: { bodySheet: () => null } }))
import { makeSceneContext } from './scene-context.ts'

const data = getGameData()
const made = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Mira', gender: 'Female', hair: { style: 1, color: 0 } }).state

function contextFor(character: Character) {
  const state: GameState = { ...made, characters: { ...made.characters, c1: character } }
  return makeSceneContext(data, () => state)
}

describe('makeSceneContext staysAtRange (who stands home in the Fight scene, 2026-12-11 fix round 1)', () => {
  const base = made.characters.c1!
  const bolt = { id: 'r1', when: { kind: 'always' as const }, then: { kind: 'skill' as const, skillId: SKILL.MG_COLDBOLT, level: 1 } }

  it('keeps a caster home: a short weapon but a bolt in its rule list fights from the back line, as the game places it', () => {
    const mage: Character = { ...base, job: 'Mage', skills: { [SKILL.MG_COLDBOLT]: 1 }, skillRules: [bolt] }
    expect(contextFor(mage).staysAtRange?.('c1')).toBe(true)
  })

  it('walks up a short-weapon member with no ranged skill in its rules', () => {
    expect(contextFor({ ...base, skillRules: [] }).staysAtRange?.('c1')).toBe(false)
  })

  it('does not count a switched-off bolt rule', () => {
    const mage: Character = { ...base, job: 'Mage', skills: { [SKILL.MG_COLDBOLT]: 1 }, skillRules: [{ ...bolt, enabled: false }] }
    expect(contextFor(mage).staysAtRange?.('c1')).toBe(false)
  })
})
