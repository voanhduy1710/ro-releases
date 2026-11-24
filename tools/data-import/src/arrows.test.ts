import { describe, expect, it } from 'vitest'
import { importArrowCrafting } from './arrows.ts'
import { buildNameIndex, itemIndex } from './names.ts'
import { openReference } from './reference.ts'
import { Report } from './report.ts'
import { fixtureReference } from './test-fixture.ts'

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

describe('arrow crafting rows, as SkillArrowDatabase::parseBodyNode reads them (skill.cpp:15979-16036)', () => {
  const header = 'Header:\n  Type: CREATE_ARROW_DB\n  Version: 1\n'
  const names = buildNameIndex([
    { id: 1, aegisName: 'Stone' },
    { id: 2, aegisName: 'Gem' },
    { id: 1750, aegisName: 'Arrow' },
    { id: 1751, aegisName: 'Silver_Arrow' }
  ])

  it('skips an amount above MAX_AMOUNT and stops a row at an unknown product or a bad amount', () => {
    const reference = fixtureReference({
      'db/create_arrow_db.yml': `${header}Body:
  - Source: Stone
    Make:
      - Item: Arrow
        Amount: 30001
      - Item: Silver_Arrow
        Amount: 3
  - Source: Gem
    Make:
      - Item: Arrow
        Amount: 4
      - Item: Nothing_Arrow
        Amount: 1
  - Source: Stone
    Make:
      - Item: Arrow
        Amount: 7
      - Item: Silver_Arrow
        Amount: many
`
    })
    const rows = new Report()
    // Gem is dropped whole (a new source whose row failed); Stone keeps the Arrow line its second row read before
    // the bad amount, as the reference changes an existing entry in place before it gives up.
    expect(importArrowCrafting(reference, rows, names)).toEqual([{ sourceItemId: 1, makes: [{ arrowItemId: 1751, amount: 3 }, { arrowItemId: 1750, amount: 7 }] }])
    expect(rows.ofKind('arrow-amount-too-large')).toHaveLength(1)
    expect(rows.ofKind('arrow-unknown-item')).toHaveLength(1)
    expect(rows.ofKind('arrow-bad-amount')).toHaveLength(1)
  })

  it('removes a product with amount 0 and warns when there is none to remove', () => {
    const reference = fixtureReference({
      'db/create_arrow_db.yml': `${header}Body:
  - Source: Stone
    Make:
      - Item: Arrow
        Amount: 5
      - Item: Silver_Arrow
        Amount: 2
  - Source: Stone
    Make:
      - Item: Silver_Arrow
        Amount: 0
      - Item: Silver_Arrow
        Amount: 0
`
    })
    const rows = new Report()
    expect(importArrowCrafting(reference, rows, names)).toEqual([{ sourceItemId: 1, makes: [{ arrowItemId: 1750, amount: 5 }] }])
    expect(rows.ofKind('arrow-remove-missing')).toHaveLength(1)
  })
})
