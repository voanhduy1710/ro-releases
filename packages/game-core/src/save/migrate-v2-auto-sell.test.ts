import { describe, expect, it } from 'vitest'
import { createNewGame } from '../engine/new-game.ts'
import { fromVersion2 } from './migrate-v2.ts'
import { shapeProblem } from './validate.ts'

describe('fromVersion2: auto-sell rules (stage 4 Task 8)', () => {
  const old = { version: 2, parties: {}, account: { zeny: 5, autoSellRules: [{ itemId: 909 }, { itemId: 510, keep: 7 }] } }

  it('gives every rule without keep a keep of 0 and leaves one that has it', () => {
    const copy = structuredClone(old)
    const migrated = fromVersion2(old) as typeof old
    expect(migrated.account.autoSellRules).toEqual([{ itemId: 909, keep: 0 }, { itemId: 510, keep: 7 }])
    expect(migrated.account.zeny).toBe(5)
    expect(old).toEqual(copy)
  })

  it('leaves a save without a rule list alone', () => {
    // `pets` and `tameOrders` come from the companions' part of the same step (stage 6).
    expect(fromVersion2({ version: 2, parties: {}, account: { zeny: 1 } })).toEqual({ version: 2, parties: {}, account: { zeny: 1, pets: {}, tameOrders: [] } })
  })

  it('makes a shape that the shape check accepts, and the check refuses a rule without keep', () => {
    const state: any = structuredClone(createNewGame(1))
    state.account.autoSellRules = [{ itemId: 909, keep: 0 }]
    expect(shapeProblem(state)).toBeNull()
    state.account.autoSellRules = [{ itemId: 909 }]
    expect(shapeProblem(state)).toBe('account.autoSellRules[0].keep: expected a number, found nothing')
  })
})
