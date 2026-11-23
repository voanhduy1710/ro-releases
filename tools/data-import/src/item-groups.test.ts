import { beforeAll, describe, expect, it } from 'vitest'
import type { Item, ItemGroup } from '@ro-idle/game-data'
import { checkGroupScripts, importItemGroups } from './item-groups.ts'
import { buildNameIndex } from './names.ts'
import { itemIndex } from './names.ts'
import { openReference } from './reference.ts'
import { Report } from './report.ts'
import { fixtureReference } from './test-fixture.ts'
import { loadItems } from '@ro-idle/game-data/node'

const ref = openReference()
const report = new Report()
let groups: ItemGroup[]

beforeAll(() => {
  groups = importItemGroups(ref, report, itemIndex(ref))
}, 120_000)

const group = (name: string) => groups.find((g) => g.name === name)

describe('item groups of the reference', () => {
  it('has 62 groups, each with one sub-group, and skips no entry', () => {
    expect(groups).toHaveLength(62)
    expect(groups.every((g) => g.subGroups.length === 1)).toBe(true)
    expect(groups.flatMap((g) => g.subGroups).filter((s) => s.algorithm === 'All').map((s) => s.entries.length)).toHaveLength(3)
    expect(report.ofKind('item-group-unknown-item')).toEqual([])
    expect(report.ofKind('item-group-no-rate')).toEqual([])
  })

  it("puts Red Potion in Old Blue Box's group at the rate the file gives (db/pre-re/item_group_db.yml:229-230)", () => {
    const sub = group('BLUEBOX')?.subGroups[0]
    expect(sub?.algorithm).toBe('Random')
    expect(sub?.entries.find((e) => e.itemId === 501)).toEqual({ itemId: 501, rate: 12, amount: 1 })
  })

  it('opens 37 box items and reports the 10 group scripts that open nothing', () => {
    const items = loadItems()
    const check = new Report()
    expect(checkGroupScripts(items, groups, check)).toHaveLength(37)
    expect(check.ofKind('item-group-script-not-opened')).toHaveLength(10)
    expect(check.ofKind('item-group-unknown-group')).toEqual([])
  })
})

describe('item groups from a small file', () => {
  const file = [
    'Header:',
    '  Type: ITEM_GROUP_DB',
    '  Version: 5',
    'Body:',
    '  - Group: TESTBOX',
    '    SubGroups:',
    '      - SubGroup: 1',
    '        Algorithm: Random',
    '        List:',
    '          - Index: 0',
    '            Item: Red_Potion',
    '            Rate: 10',
    '            Amount: 3',
    '          - Index: 1',
    '            Item: Not_An_Item',
    '            Rate: 5',
    '          - Index: 2',
    '            Item: Blue_Potion',
    '      - SubGroup: 2',
    '        Algorithm: All',
    '        List:',
    '          - Index: 0',
    '            Item: Blue_Potion',
    '            Rate: 7'
  ].join('\n')

  it('skips an entry naming an unknown item, and one without a rate, and reports both', () => {
    const fixture = fixtureReference({ 'db/item_group_db.yml': file })
    const small = new Report()
    const out = importItemGroups(fixture, small, buildNameIndex([{ id: 501, aegisName: 'Red_Potion' }, { id: 505, aegisName: 'Blue_Potion' }]))
    expect(out).toEqual([
      {
        name: 'TESTBOX',
        subGroups: [
          { id: 1, algorithm: 'Random', entries: [{ itemId: 501, rate: 10, amount: 3 }] },
          { id: 2, algorithm: 'All', entries: [{ itemId: 505, rate: 0, amount: 1 }] }
        ]
      }
    ])
    expect(small.ofKind('item-group-unknown-item')).toHaveLength(1)
    expect(small.ofKind('item-group-unknown-item')[0]?.detail).toContain('Not_An_Item')
    expect(small.ofKind('item-group-no-rate')).toHaveLength(1)
  })

  const names = buildNameIndex([{ id: 501, aegisName: 'Red_Potion' }, { id: 505, aegisName: 'Blue_Potion' }, { id: 502, aegisName: 'Orange_Potion' }])
  const run = (lines: string[]) => {
    const rep = new Report()
    const out = importItemGroups(fixtureReference({ 'db/item_group_db.yml': ['Header:', '  Type: ITEM_GROUP_DB', '  Version: 5', 'Body:', ...lines].join('\n') }), rep, names)
    return { out, rep }
  }
  const base = [
    '  - Group: BOX',
    '    SubGroups:',
    '      - SubGroup: 1',
    '        Algorithm: Random',
    '        List:',
    '          - Index: 0',
    '            Item: Red_Potion',
    '            Rate: 10',
    '            Amount: 3',
    '          - Index: 1',
    '            Item: Blue_Potion',
    '            Rate: 5',
    '      - SubGroup: 2',
    '        Algorithm: All',
    '        List:',
    '          - Index: 0',
    '            Item: Orange_Potion'
  ]

  it('merges a later row of the same group and sub-group by Index: an entry keeps what the row does not write, a new Index is added, Algorithm stays', () => {
    const { out } = run([
      ...base,
      '  - Group: BOX',
      '    SubGroups:',
      '      - SubGroup: 1',
      '        List:',
      '          - Index: 0',
      '            Rate: 20',
      '          - Index: 1',
      '            Item: Orange_Potion',
      '            Amount: 4',
      '          - Index: 2',
      '            Item: Blue_Potion',
      '            Rate: 1'
    ])
    expect(out).toEqual([
      {
        name: 'BOX',
        subGroups: [
          {
            id: 1,
            algorithm: 'Random',
            entries: [
              { itemId: 501, rate: 20, amount: 3 },
              { itemId: 502, rate: 5, amount: 4 },
              { itemId: 505, rate: 1, amount: 1 }
            ]
          },
          { id: 2, algorithm: 'All', entries: [{ itemId: 502, rate: 0, amount: 1 }] }
        ]
      }
    ])
  })

  it('Clear on an entry (Index and Clear: true) removes only that entry', () => {
    const { out } = run([
      ...base,
      '  - Group: BOX',
      '    SubGroups:',
      '      - SubGroup: 1',
      '        List:',
      '          - Index: 0',
      '            Clear: true'
    ])
    expect(out[0]?.subGroups[0]?.entries).toEqual([{ itemId: 505, rate: 5, amount: 1 }])
    expect(out[0]?.subGroups[1]?.entries).toHaveLength(1)
  })

  it('Clear: false on an entry removes nothing', () => {
    const { out } = run([...base, '  - Group: BOX', '    SubGroups:', '      - SubGroup: 1', '        List:', '          - Index: 0', '            Clear: false'])
    expect(out[0]?.subGroups[0]?.entries).toHaveLength(2)
  })

  it('Clear on a sub-group removes the whole sub-group, and the sub-group can be written again afterwards', () => {
    const cleared = run([...base, '  - Group: BOX', '    SubGroups:', '      - Clear: 1'])
    expect(cleared.out[0]?.subGroups.map((s) => s.id)).toEqual([2])

    const again = run([
      ...base,
      '  - Group: BOX',
      '    SubGroups:',
      '      - Clear: 1',
      '      - SubGroup: 1',
      '        List:',
      '          - Index: 0',
      '            Item: Blue_Potion',
      '            Rate: 2'
    ])
    // Rewritten from nothing: no Algorithm given, so SharedPool (itemdb.cpp:3438), and none of the old entries remain.
    expect(again.out[0]?.subGroups[0]).toEqual({ id: 1, algorithm: 'SharedPool', entries: [{ itemId: 505, rate: 2, amount: 1 }] })
  })

  it('reports a box that opens a group that does not exist', () => {
    const box = { id: 1, aegisName: 'Odd_Box', effects: [{ kind: 'openGroup', group: 'NOPE' }], equipEffects: [], unequipEffects: [] } as unknown as Item
    const small = new Report()
    expect(checkGroupScripts([box], [], small)).toEqual([1])
    expect(small.ofKind('item-group-unknown-group')).toHaveLength(1)
  })
})
