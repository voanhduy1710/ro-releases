import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { shapeProblem } from '../save/validate.ts'
import { applyCommand } from './commands.ts'
import { addCharacter, characterIn, debugGame, KNIGHT, play } from './test-kit.ts'

const data = loadTestData()

describe('setLook (stage 6 Task 8)', () => {
  it('changes hair style, hair colour and clothes colour, each only when given, for free', () => {
    const { state, id } = addCharacter(debugGame(), data, KNIGHT)
    const before = characterIn(state, id)
    const zeny = state.account.zeny
    const dyed = play(state, data, { kind: 'setLook', characterId: id, hairColor: 6, clothesColor: 3 })
    expect(characterIn(dyed, id)).toEqual({ ...before, hair: { style: before.hair.style, color: 6 }, clothesColor: 3 })
    expect(dyed.account.zeny).toBe(zeny)
    const styled = play(dyed, data, { kind: 'setLook', characterId: id, hairStyle: 12 })
    expect(characterIn(styled, id)).toMatchObject({ hair: { style: 12, color: 6 }, clothesColor: 3 })
  })

  it('refuses an unknown character and values that are not whole numbers from 0 to 999, changing nothing', () => {
    const { state, id } = addCharacter(debugGame(), data, KNIGHT)
    expect(applyCommand(state, data, { kind: 'setLook', characterId: 'c99', hairColor: 1 }).error?.kind).toBe('unknownCharacter')
    for (const bad of [-1, 1000, 1.5, Number.NaN, '3' as unknown as number]) {
      const result = applyCommand(state, data, { kind: 'setLook', characterId: id, clothesColor: bad })
      expect(result.error).toMatchObject({ kind: 'invalidInput', field: 'clothesColor' })
      expect(result.state).toBe(state)
    }
  })

  it('a save with a clothes colour round-trips, one without it still loads, and a bad one is named', () => {
    const { state, id } = addCharacter(debugGame(), data, KNIGHT)
    const dyed = play(state, data, { kind: 'setLook', characterId: id, clothesColor: 2 })
    const loaded = parseSave(serializeSave(dyed))
    expect('state' in loaded && loaded.state.characters[id]?.clothesColor).toBe(2)
    expect(characterIn(state, id).clothesColor).toBeUndefined()
    expect(shapeProblem(state)).toBeNull()
    const bad = { ...dyed, characters: { ...dyed.characters, [id]: { ...characterIn(dyed, id), clothesColor: -2 } } }
    expect(shapeProblem(bad)).toContain('clothesColor')
  })
})

describe('hair styles that were removed (no client art)', () => {
  it('a new character cannot be made with one, for that gender', () => {
    const made = (gender: 'Male' | 'Female') => applyCommand(debugGame(), data, { kind: 'createCharacter', name: 'Hair', gender, hair: { style: 108, color: 0 } })
    expect(made('Female').error).toMatchObject({ kind: 'invalidInput', field: 'hair' })
    expect(made('Male').error).toBeNull()
  })

  it('setLook refuses one and changes nothing', () => {
    const girl = play(debugGame(), data, { kind: 'createCharacter', name: 'Hair', gender: 'Female', hair: { style: 5, color: 0 } })
    const id = Object.keys(girl.characters)[0]!
    const result = applyCommand(girl, data, { kind: 'setLook', characterId: id, hairStyle: 108 })
    expect(result.error).toMatchObject({ kind: 'invalidInput', field: 'hairStyle' })
    expect(result.state).toBe(girl)
  })
})
