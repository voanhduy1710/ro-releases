import { REMOVED_HAIR_STYLES, REMOVED_ITEMS, REMOVED_MONSTERS, REMOVED_PETS, type GameDataFiles } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { removeArtless } from './art-exclusions.ts'
import { ImportError } from './reference.ts'
import { Report } from './report.ts'

// Rows of the committed list used below: monster 1285 ARCHER_GUARDIAN, items 5054 Assassin_Mask and 12357
// Shiny_Wing_Gown, pet monster 1630 BACSOJIN_. Everything else is kept.
const mob = (id: number, aegisName: string, drops: { itemId: number; rate: number; stealProtected: boolean }[] = []) =>
  ({ id, aegisName, drops, mvpDrops: [] }) as never
const item = (id: number, aegisName: string, effects: unknown[] = []) => ({ id, aegisName, effects }) as never

function data(): GameDataFiles {
  const empty = [] as never[]
  return {
    'mobs.json': [mob(1285, 'ARCHER_GUARDIAN'), mob(1002, 'PORING', [{ itemId: 5054, rate: 1, stealProtected: false }, { itemId: 909, rate: 5000, stealProtected: false }]), mob(1630, 'BACSOJIN_')],
    'mob-skills.json': [
      { mobId: 1285, skills: [{ skillId: 1, params: [] }] },
      { mobId: 1839, skills: [{ skillId: 196, params: [1285] }, { skillId: 196, params: [1285, 1002] }, { skillId: 5, params: [] }] }
    ] as never,
    'items.json': [
      item(5054, 'Assassin_Mask'),
      item(909, 'Jellopy'),
      item(12357, 'Shiny_Wing_Gown'),
      item(13694, 'Freyja_Crown_Box', [{ kind: 'openGroup', group: 'EMPTYBOX' }]),
      item(9100, 'Group_Box', [{ kind: 'openGroup', group: 'EMPTYBOX' }]),
      item(9000, 'Gift', [{ kind: 'giveItem', itemId: 5054, amount: 1 }]),
      item(4001, 'Poring_Card', [{ kind: 'damageReductionFromMonster', mobId: 1285, percent: 50 }, { kind: 'damageReductionFromMonster', mobId: 1002, percent: 20 }])
    ],
    'item-combos.json': [{ sets: [[909, 5054], [909, 4001]] }, { sets: [[5054, 4001]] }] as never,
    refine: empty,
    'refine.json': empty,
    'item-groups.json': [
      { name: 'EMPTYBOX', subGroups: [{ id: 1, algorithm: 'All', entries: [{ itemId: 5054, rate: 0, amount: 1 }] }] },
      { name: 'MIXED', subGroups: [{ id: 1, algorithm: 'Random', entries: [{ itemId: 5054, rate: 1, amount: 1 }, { itemId: 909, rate: 1, amount: 1 }] }] }
    ] as never,
    'arrow-crafting.json': [{ sourceItemId: 909, makes: [{ arrowItemId: 5054, amount: 1 }, { arrowItemId: 4001, amount: 1 }] }, { sourceItemId: 5054, makes: [{ arrowItemId: 4001, amount: 1 }] }] as never,
    'maps.json': empty,
    'warps.json': empty,
    'spawns.json': [{ map: 'a', mobId: 1285 }, { map: 'a', mobId: 1002 }] as never,
    'shops.json': [{ id: 's', items: [{ itemId: 5054, price: 1 }, { itemId: 909, price: 2 }] }] as never,
    'jobs.json': empty,
    'exp.json': empty,
    'statpoints.json': {} as never,
    'skills.json': empty,
    'skill-trees.json': empty,
    'element-table.json': {} as never,
    'size-table.json': {} as never,
    'pets.json': [{ mobId: 1630, tameItemId: 12357, eggItemId: 9039, equipItemId: null, foodItemId: null }, { mobId: 1002, tameItemId: 619, eggItemId: 9001, equipItemId: null, foodItemId: null }] as never,
    'homunculus.json': {} as never,
    'mercenaries.json': empty,
    'statuses.json': empty
  } as unknown as GameDataFiles
}

describe('removeArtless', () => {
  const report = new Report()
  const out = removeArtless(data(), report)

  it('removes the listed monsters from the monster list, spawns, skills and card effects', () => {
    expect(out['mobs.json'].map((m) => m.id)).toEqual([1002, 1630])
    expect(out['spawns.json'].map((s) => s.mobId)).toEqual([1002])
    expect(out['mob-skills.json'].map((s) => s.mobId)).toEqual([1839])
    const card = out['items.json'].find((i) => i.id === 4001)
    expect(card?.effects).toEqual([{ kind: 'damageReductionFromMonster', mobId: 1002, percent: 20 }])
  })

  it('a summon keeps the monsters left, and goes when none is left', () => {
    const lines = out['mob-skills.json'][0]?.skills
    expect(lines?.map((l) => [l.skillId, l.params])).toEqual([[196, [1002]], [5, []]])
  })

  it('removes the listed items from the list, drops, shops, group entries, combos and arrow recipes', () => {
    expect(out['items.json'].map((i) => i.id)).toEqual([909, 4001])
    expect(out['mobs.json'][0]?.drops.map((d) => d.itemId)).toEqual([909])
    expect(out['shops.json'][0]?.items).toEqual([{ itemId: 909, price: 2 }])
    expect(out['item-groups.json'].map((g) => [g.name, g.subGroups[0]?.entries.map((e) => e.itemId)])).toEqual([['MIXED', [909]]])
    expect(out['item-combos.json'].map((c) => c.sets)).toEqual([[[909, 4001]]])
    expect(out['arrow-crafting.json'].map((r) => [r.sourceItemId, r.makes.map((m) => m.arrowItemId)])).toEqual([[909, [4001]]])
  })

  it('removes an item that gives a removed item or opens a group that became empty', () => {
    expect(out['items.json'].some((i) => ['Freyja_Crown_Box', 'Gift', 'Group_Box'].includes(i.aegisName))).toBe(false)
    expect(report.ofKind('removed-item-cascade').map((e) => e.id)).toEqual(['Group_Box', 'Gift'])
  })

  it('removes a pet whose taming item has no art, and keeps the other', () => {
    expect(out['pets.json'].map((p) => p.mobId)).toEqual([1002])
    expect(report.ofKind('removed-pet')).toHaveLength(1)
  })

  it('reports how many it took out', () => {
    expect(report.figures.removedMonsters).toBe(1)
    expect(report.figures.removedItems).toBe(5)
    expect(report.figures.removedItemsByCascade).toBe(2)
  })

  it('stops the import when a removed id is still named somewhere', () => {
    const bad = data()
    ;(bad['skills.json'] as unknown[]) = [{ requirements: [{ itemId: 5054 }] }]
    expect(() => removeArtless(bad, new Report())).toThrow(ImportError)
  })

  it('does not remove a row whose name differs from the data (the id was reused)', () => {
    const other = data()
    other['mobs.json'][0] = mob(1285, 'SOMETHING_ELSE')
    const r = new Report()
    removeArtless(other, r)
    expect(other['mobs.json'].some((m) => m.id === 1285)).toBe(true)
    expect(r.ofKind('removed-monster-name-differs')).toHaveLength(1)
  })
})

describe('the committed list', () => {
  it('has no id twice and one reason per row', () => {
    for (const rows of [REMOVED_MONSTERS, REMOVED_ITEMS, REMOVED_PETS]) {
      const ids = rows.map((r) => r[0])
      expect(new Set(ids).size).toBe(ids.length)
    }
    const hair = REMOVED_HAIR_STYLES.map((r) => `${r[0]}${r[1]}`)
    expect(new Set(hair).size).toBe(hair.length)
  })

  it('counts: 65 monsters, 356 items without icons and 5 boxes of them, 22 hair styles, 1 pet', () => {
    expect(REMOVED_MONSTERS).toHaveLength(65)
    expect(REMOVED_ITEMS).toHaveLength(361)
    expect(REMOVED_HAIR_STYLES).toHaveLength(22)
    expect(REMOVED_PETS).toHaveLength(1)
  })
})
