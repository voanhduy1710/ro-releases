import { describe, expect, it } from 'vitest'
import { importArrowCrafting } from './arrows.ts'
import { itemIndex } from './names.ts'
import { openReference } from './reference.ts'
import { Report } from './report.ts'

const ref = openReference()
const items = itemIndex(ref)
const report = new Report()
const recipes = importArrowCrafting(ref, report, items)

describe('arrow crafting of the reference (db/create_arrow_db.yml)', () => {
  it('has 136 source items making 21 distinct arrows, and skips nothing', () => {
    expect(recipes).toHaveLength(136)
    expect(new Set(recipes.flatMap((r) => r.makes.map((m) => m.arrowItemId))).size).toBe(21)
    expect(report.ofKind('arrow-unknown-item')).toEqual([])
  })

  it('makes Incisive Arrow and Sleep Arrow, 50 each, from an Old Blue Box (file lines 31-35)', () => {
    const recipe = recipes.find((r) => r.sourceItemId === items.id('Old_Blue_Box'))
    expect(recipe?.makes).toEqual([
      { arrowItemId: items.id('Incisive_Arrow'), amount: 50 },
      { arrowItemId: items.id('Sleep_Arrow'), amount: 50 }
    ])
  })

  it('makes no Arrow of Counter Evil', () => {
    const counter = items.id('Arrow_Of_Counter_Evil')
    expect(recipes.some((r) => r.makes.some((m) => m.arrowItemId === counter))).toBe(false)
  })
})
