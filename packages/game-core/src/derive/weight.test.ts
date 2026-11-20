import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { dressed } from '../equipment/test-kit.ts'
import { wornPieces } from '../equipment/worn.ts'
import { weightCarried, weightLimit } from './weight.ts'

const data = loadTestData()

const item = (aegisName: string) => {
  const found = data.itemByName(aegisName)
  if (found === undefined) throw new Error(`no item ${aegisName} in the test data`)
  return found
}

describe('weightLimit', () => {
  it('is the job base weight + STR x 300 + flat bonuses', () => {
    const swordman = data.job('Swordman')
    expect(swordman?.baseWeight).toBe(28000)
    // 28000 + 1 x 300.
    expect(weightLimit(swordman, 1, 0)).toBe(28300)
    // 28000 + 99 x 300 = 57700; + 2000 bonus.
    expect(weightLimit(swordman, 99, 2000)).toBe(59700)
    expect(weightLimit(undefined, 10, 0)).toBe(3000)
  })
})

describe('weightCarried', () => {
  it('adds the carried consumables and every worn piece', () => {
    const sword = item('Sword')
    const potion = item('Red_Potion')
    const { character, state } = dressed(
      'Swordman',
      { rightHand: { item: sword.id, cards: [item('Andre_Card').id] }, armor: { item: item('Cotton_Shirt').id } },
      { carried: { [potion.id]: 10, 99999999: 5 } }
    )
    // Sword 500 + Cotton Shirt 100 + 10 Red Potions x 70; the card and the unknown item weigh nothing.
    expect([sword.weight, potion.weight]).toEqual([500, 70])
    expect(weightCarried(character, wornPieces(character, state, data), data)).toBe(1300)
  })
})
