import { applyCommand, createNewGame, type Character } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { lookChoices, lookCommand, type DyeLookup } from './look-view.ts'

const data = getGameData()
const made = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 3, color: 0 } }).state
const novice = made.characters.c1 as Character
// Style 3 has hair dyes 1-8, style 4 only 1-2; Novice bodies have clothes dyes 1-4.
const lookup: DyeLookup = {
  hairColors: (style) => (style === 3 ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : style === 4 ? [0, 1, 2] : [0]),
  bodyColors: (job) => (job === 'Novice' ? [0, 1, 2, 3, 4] : [0])
}

describe('Look card (stage 6 Task 8)', () => {
  it('offers the styles and the dyes the art has, with the current ones', () => {
    expect(lookChoices({ ...novice, hair: { style: 3, color: 6 }, clothesColor: 2 }, lookup)).toEqual({
      hairStyle: 3,
      firstStyle: 1,
      lastStyle: 31,
      hairColors: [0, 1, 2, 3, 4, 5, 6, 7, 8],
      hairColor: 6,
      clothesColors: [0, 1, 2, 3, 4],
      clothesColor: 2
    })
    expect(lookChoices(novice, lookup).clothesColor).toBe(0)
  })

  it('a new hair style keeps a dye it has and drops one it lacks', () => {
    const dyed = { ...novice, hair: { style: 3, color: 6 } }
    expect(lookCommand(dyed, lookup, { hairStyle: 4 })).toEqual({ kind: 'setLook', characterId: 'c1', hairStyle: 4, hairColor: 0 })
    expect(lookCommand({ ...dyed, hair: { style: 3, color: 2 } }, lookup, { hairStyle: 4 })).toEqual({ kind: 'setLook', characterId: 'c1', hairStyle: 4 })
    expect(lookCommand(dyed, lookup, { clothesColor: 3 })).toEqual({ kind: 'setLook', characterId: 'c1', clothesColor: 3 })
    const after = applyCommand(made, data, lookCommand(dyed, lookup, { clothesColor: 3 }))
    expect(after.error).toBeNull()
    expect(after.state.characters.c1?.clothesColor).toBe(3)
  })
})
