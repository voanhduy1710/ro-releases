import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from './commands.ts'
import { createNewGame } from './new-game.ts'
import { play } from './test-kit.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { CURRENT_SAVE_VERSION } from '../save/migrate.ts'

const data = loadTestData()
function stocked() {
  return play(createNewGame(1), data,
    { kind: 'createCharacter', name: 'Test', gender: 'Male', hair: { style: 1, color: 0 } },
    { kind: 'setDebug', on: true },
    { kind: 'debugGiveItem', itemId: 501, amount: 1000 },
    { kind: 'debugGiveItem', itemId: 502, amount: 1000 })
}
describe('carryMany', () => {
  it('moves partial quantities of several stacks, adds to carried amounts, roundtrips save v4', () => {
    const before = play(stocked(), data, { kind: 'carryItem', characterId: 'c1', itemId: 501, amount: 2 })
    const command = { kind: 'carryMany', characterId: 'c1', stacks: [{ itemId: 501, amount: 3 }, { itemId: 502, amount: 4 }] } as const
    const moved = applyCommand(before, data, { ...command, stacks: [...command.stacks] })
    expect(moved.error).toBeNull()
    expect(moved.state.characters.c1!.carried).toMatchObject({ 501: 5, 502: 4 })
    expect(moved.state.account.storage.stacks).toMatchObject({ 501: 995, 502: 996 })
    expect(applyCommand(before, data, { ...command, stacks: [...command.stacks] })).toEqual(moved)
    const read = parseSave(serializeSave(moved.state))
    expect('state' in read && read.state.version).toBe(CURRENT_SAVE_VERSION)
    expect('state' in read && read.state.characters.c1!.carried).toEqual(moved.state.characters.c1!.carried)
  })
  it('rolls back earlier moves when a later quantity or total weight is refused', () => {
    const before = stocked()
    for (const amount of [1001, 1000]) {
      const result = applyCommand(before, data, { kind: 'carryMany', characterId: 'c1', stacks: [{ itemId: 501, amount: 1 }, { itemId: 502, amount }] })
      expect(result.error).not.toBeNull()
      expect(result.state).toBe(before)
      expect(before.characters.c1!.carried[501]).toBeUndefined()
    }
  })
  it('rejects duplicate, zero, fractional and equipment entries without moving anything', () => {
    const before = stocked()
    for (const stacks of [[], [{ itemId: 501, amount: 0 }], [{ itemId: 501, amount: 0.5 }], [{ itemId: 1201, amount: 1 }], [{ itemId: 501, amount: 1 }, { itemId: 501, amount: 1 }]]) {
      const result = applyCommand(before, data, { kind: 'carryMany', characterId: 'c1', stacks })
      expect(result.error).not.toBeNull()
      expect(result.state).toBe(before)
    }
  })
})
