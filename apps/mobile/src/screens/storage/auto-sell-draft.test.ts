import { tuning } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { addedText, addRules, dropRule, parseKeep, ruleCandidates, setKeep, stackRuleCandidates } from './auto-sell-draft.ts'
import type { StorageRow } from './storage-rows.ts'

const row = (over: Partial<StorageRow>): StorageRow => ({
  key: 'k',
  itemId: 909,
  name: 'Jellopy',
  baseName: 'Jellopy',
  amount: 1,
  refine: 0,
  cards: [],
  type: 'Etc',
  filter: 'etc',
  sellEach: 3,
  worn: false,
  subtitle: '',
  ...over
})

describe('auto-sell draft (stage 4 Task 8)', () => {
  it('offers only plain items NPCs buy: never a card or a piece', () => {
    const rows = [
      row({ itemId: 909 }),
      row({ itemId: 4001, type: 'Card', filter: 'cards', sellEach: 10 }),
      row({ itemId: 1201, type: 'Weapon', pieceId: 'i1' }),
      row({ itemId: 7000, sellEach: 0 }),
      row({ itemId: 909, key: 'again' })
    ]
    expect(ruleCandidates(rows)).toEqual([909])
  })

  it('adds one rule per new item and keeps the rules already there', () => {
    const result = addRules([{ itemId: 909, keep: 100 }], [909, 914], 0)
    expect(result.added).toBe(1)
    expect(addedText(result)).toBe('Added 1 rule.')
    const rules = result.rules
    expect(rules).toEqual([
      { itemId: 909, keep: 100 },
      { itemId: 914, keep: 0 }
    ])
    expect(setKeep(rules, 914, 5)[1]).toEqual({ itemId: 914, keep: 5 })
    expect(dropRule(rules, 909)).toEqual([{ itemId: 914, keep: 0 }])
  })

  it('says how many rules the cap left out', () => {
    const full = Array.from({ length: tuning.maxAutoSellRules - 1 }, (_, n) => ({ itemId: 10_000 + n, keep: 0 }))
    const result = addRules(full, [909, 914, 915], 0)
    expect(result.added).toBe(1)
    expect(result.leftOut).toBe(2)
    expect(addedText(result)).toBe(`Added 1 rule; 2 left out: the list holds at most ${tuning.maxAutoSellRules} rules.`)
  })

  it('reads a keep amount of 0 or more', () => {
    expect(parseKeep('0')).toBe(0)
    expect(parseKeep('12')).toBe(12)
    expect(parseKeep('-1')).toBeNull()
    expect(parseKeep('x')).toBeNull()
  })
})

describe('stackRuleCandidates (from queryStorage results, by item id only)', () => {
  it('keeps stacks NPCs buy, never a card, a piece or an empty stack, in order', () => {
    const data = getGameData()
    const ids = stackRuleCandidates(
      [
        { kind: 'stack', itemId: 914, amount: 3 },
        { kind: 'stack', itemId: 4001, amount: 1 },
        { kind: 'piece', piece: { id: 'i1', itemId: 1201, refine: 0, cards: [] }, wornBy: null },
        { kind: 'stack', itemId: 909, amount: 0 },
        { kind: 'stack', itemId: 909, amount: 7 }
      ],
      data
    )
    expect(ids).toEqual([914, 909])
  })
})
