import { describe, expect, it } from 'vitest'
import { importArrowCrafting } from './arrows.ts'
import { buildNameIndex, itemIndex } from './names.ts'
import { openReference } from './reference.ts'
import { Report } from './report.ts'
import { fixtureReference } from './test-fixture.ts'

describe('arrow crafting from the real reference', () => {
  const ref = openReference()
  const recipes = importArrowCrafting(ref, new Report(), itemIndex(ref))

  it('has 136 source items making 21 distinct arrows', () => {
    expect(recipes).toHaveLength(136)
    expect(new Set(recipes.map((r) => r.sourceItemId)).size).toBe(136)
    expect(new Set(recipes.flatMap((r) => r.makes.map((m) => m.arrowItemId))).size).toBe(21)
  })

  it('keeps every product of a source in the file order: Old Blue Box makes 50 Sharp and 50 Sleep Arrows', () => {
    // db/create_arrow_db.yml:36-41
    expect(recipes[0]).toEqual({ sourceItemId: 603, makes: [{ arrowItemId: 1764, amount: 50 }, { arrowItemId: 1768, amount: 50 }] })
  })

  it('Flame Heart makes Fire Arrows', () => {
    expect(recipes.find((r) => r.sourceItemId === 994)?.makes.map((m) => m.arrowItemId)).toContain(1752)
  })
})

describe('arrow crafting rows', () => {
  const header = 'Header:\n  Type: CREATE_ARROW_DB\n  Version: 1\n'
  const items = buildNameIndex([
    { id: 1, aegisName: 'Stone' },
    { id: 2, aegisName: 'Gem' },
    { id: 1750, aegisName: 'Arrow' },
    { id: 1751, aegisName: 'Silver_Arrow' }
  ])

  it('lets an import replace an amount, remove a product with amount 0 and warns about unknown names', () => {
    const reference = fixtureReference({
      'db/create_arrow_db.yml': `${header}Body:\n  - Source: Stone\n    Make:\n      - Item: Arrow\n        Amount: 5\n      - Item: Silver_Arrow\n        Amount: 2\n  - Source: Nothing\n    Make:\n      - Item: Arrow\n        Amount: 1\nFooter:\n  Imports:\n  - Path: db/import/create_arrow_db.yml\n`,
      'db/import-tmpl/create_arrow_db.yml': `${header}Body:\n  - Source: Stone\n    Make:\n      - Item: Arrow\n        Amount: 9\n      - Item: Silver_Arrow\n        Amount: 0\n  - Source: Gem\n    Make:\n      - Item: Arrow\n        Amount: 0\n`
    })
    const report = new Report()
    expect(importArrowCrafting(reference, report, items)).toEqual([{ sourceItemId: 1, makes: [{ arrowItemId: 1750, amount: 9 }] }])
    expect(JSON.stringify(report.toJson())).toContain('arrow-unknown-source')
  })

  it('skips an amount above MAX_AMOUNT and drops a new row on an unknown product or a bad amount (skill.cpp:16003-16036)', () => {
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
    const report = new Report()
    // Gem is dropped whole (new row, unknown product); Stone keeps the Arrow line of its second row read before the
    // bad amount, as the reference changes an existing entry in place before it gives up.
    expect(importArrowCrafting(reference, report, items)).toEqual([{ sourceItemId: 1, makes: [{ arrowItemId: 1751, amount: 3 }, { arrowItemId: 1750, amount: 7 }] }])
    const kinds = report.entries.map((e) => e.kind)
    expect(kinds).toContain('arrow-amount-too-large')
    expect(kinds).toContain('arrow-unknown-product')
    expect(kinds).toContain('arrow-bad-amount')
  })
})
