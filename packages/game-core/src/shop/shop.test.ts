import { describe, expect, it } from 'vitest'
import type { Shop } from '@ro-idle/game-data'
import { loadTestData } from '../data/test-data.ts'
import { gameWith, withCharacter } from '../companions/test-kit.ts'
import { priceAt } from './shop.ts'
import { SKILL } from '../skills/ids.ts'

const data = loadTestData()
const shop = (price: number, discount: boolean): Shop => ({ id: 'shop', name: 'Shop', map: 'prontera', x: 0, y: 0, discount, items: [{ itemId: 1201, price }] })
describe('NPC Discount flag', () => {
  it('discounts flagged shops only, for Discount and Compulsion Discount', () => {
    for (const skills of [{ [SKILL.MC_DISCOUNT]: 10 }, { 224: 5 }]) {
      const state = withCharacter(gameWith(data), 'c1', { skills })
      expect(priceAt(state, [shop(100, false)], 1201)).toBe(100)
      expect(priceAt(state, [shop(100, true)], 1201)).toBeLessThan(100)
    }
  })
  it('compares offers after discount, regardless of shop order', () => {
    const state = withCharacter(gameWith(data), 'c1', { skills: { [SKILL.MC_DISCOUNT]: 10 } })
    const shops = [shop(90, false), shop(100, true)]
    expect(priceAt(state, shops, 1201)).toBe(76)
    expect(priceAt(state, shops.reverse(), 1201)).toBe(76)
  })
})
