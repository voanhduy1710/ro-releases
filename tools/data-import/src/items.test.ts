import { beforeAll, describe, expect, it } from 'vitest'
import type { Item, ItemCombo, RefineTable } from '@ro-idle/game-data'
import { importCombos } from './combos.ts'
import { importPets } from './companions.ts'
import { importItems, type ItemImport } from './items.ts'
import { buildNameIndex } from './names.ts'
import { openReference } from './reference.ts'
import { importRefine } from './refine.ts'
import { Report } from './report.ts'
import { scriptContext } from './script-context.ts'
import { fixtureReference } from './test-fixture.ts'

const ref = openReference()
const report = new Report()
let result: ItemImport
let combos: ItemCombo[]
let refine: RefineTable[]
const item = (aegisName: string): Item | undefined => result.items.find((i) => i.aegisName === aegisName)

beforeAll(() => {
  const ctx = scriptContext(ref)
  result = importItems(ref, report, ctx)
  combos = importCombos(ref, report, ctx)
  importPets(ref, report, ctx)
  refine = importRefine(ref, report, ctx.items)
}, 120_000)

describe('items', () => {
  it('merges the three Pre-Renewal item files', () => {
    // 2,017 equipment + 1,905 usable + 2,247 etc.
    expect(result.items).toHaveLength(6169)
    expect(new Set(result.items.map((i) => i.id)).size).toBe(6169)
    expect(result.items.filter((i) => i.type === 'Card')).toHaveLength(538)
    expect(result.items.filter((i) => i.type === 'Weapon')).toHaveLength(707)
  })

  it('translates the Anubis Card into one typed effect', () => {
    const card = item('Anubis_Card')
    expect(card).toMatchObject({ id: 4138, type: 'Card', slotsWorn: ['leftHand'], fullyTranslated: true })
    expect(card?.script).toBe('bonus2 bSubRace,RC_Angel,30;')
    expect(card?.effects).toEqual([{ kind: 'damageReductionFromRace', race: 'Angel', percent: 30 }])
  })

  it('reads equipment fields', () => {
    expect(item('Sword')).toMatchObject({
      id: 1101,
      type: 'Weapon',
      weaponType: '1hSword',
      buy: 100,
      sell: 50,
      weight: 500,
      attack: 25,
      slots: 3,
      slotsWorn: ['rightHand'],
      weaponLevel: 1,
      equipLevelMin: 2,
      refineable: true
    })
    expect(item('Sword')?.jobs).toContain('Swordman')
    expect(item('Sword')?.jobs).not.toContain('Mage')
    expect(item('Anubis_Card')?.jobs).toBeNull()
  })

  it('keeps an if condition on the effects inside it', () => {
    // Item 1188 gives bonuses only at certain learned skill levels: if (getskilllv("SM_BASH") == 10) ...
    const conditional = result.items.find((i) => i.id === 1188)
    expect(conditional?.script).toContain('getskilllv')
    const guarded = conditional?.effects.filter((e) => e.when !== undefined) ?? []
    expect(guarded.length).toBeGreaterThan(0)
    expect(JSON.stringify(guarded[0]?.when)).toContain('"kind":"skillLevel"')
    expect(conditional?.fullyTranslated).toBe(true)
  })

  it('marks items whose timed bonus (autobonus) is translated but not active yet', () => {
    const timed = result.items.filter((i) => [...i.effects, ...i.equipEffects, ...i.unequipEffects].some((e) => e.kind === 'timedBonus'))
    expect(timed.length).toBeGreaterThan(20)
    expect(timed.every((i) => i.hasInactiveEffects)).toBe(true)
    expect(result.items.filter((i) => i.hasInactiveEffects)).toHaveLength(timed.length)
  })

  it('turns refine-based values into formulas', () => {
    const refined = result.items.filter((i) => JSON.stringify(i.effects).includes('"kind":"refine"'))
    expect(refined.length).toBeGreaterThan(50)
  })

  it('translates consumables', () => {
    expect(item('Red_Potion')?.effects).toEqual([{ kind: 'itemHeal', hp: { kind: 'random', min: 45, max: 65 }, sp: 0 }])
  })

  it('prints the translation coverage and records it in the report', () => {
    const coverage = report.figures.itemScriptCoveragePercent
    console.log(`item script coverage: ${result.fullyTranslated} of ${result.scripted} scripted items (${coverage}%)`)
    expect(report.figures.itemsWithScript).toBe(result.scripted)
    expect(coverage).toBeGreaterThanOrEqual(80)
    const untranslatedItems = new Set(report.ofKind('item-script-untranslated').map((e) => e.id))
    expect(untranslatedItems.size).toBe(result.scripted - result.fullyTranslated)
  })
})

describe('a script statement the translator does not know (Review Focus 2)', () => {
  it('still imports the item, keeps the raw script and reports the statement', () => {
    const fixture = fixtureReference({
      'db/item_db.yml': [
        'Header:',
        '  Type: ITEM_DB',
        '  Version: 3',
        'Body:',
        '  - Id: 501',
        '    AegisName: Odd_Potion',
        '    Name: Odd Potion',
        '    Type: Healing',
        '    Script: |',
        '      percentheal 10,0;',
        '      frobnicate 3,"x";',
        ''
      ].join('\n')
    })
    const fixtureReport = new Report()
    const empty = buildNameIndex([])
    const imported = importItems(fixture, fixtureReport, { items: empty, mobs: empty, skills: empty, status: () => null })

    expect(imported.items).toHaveLength(1)
    const odd = imported.items[0]
    expect(odd?.script).toBe('percentheal 10,0;\nfrobnicate 3,"x";')
    expect(odd?.effects).toEqual([{ kind: 'percentHeal', hp: 10, sp: 0 }])
    expect(odd?.fullyTranslated).toBe(false)
    expect(fixtureReport.toJson().entries).toEqual([
      { kind: 'item-script-untranslated', file: 'db/item_db.yml', id: 501, detail: 'Script: frobnicate 3,"x";' }
    ])
    expect(fixtureReport.figures.itemScriptCoveragePercent).toBe(0)
  })
})

describe('ignored script statements', () => {
  it('warns once for a fixture script naming monster 99999 and keeps the item fully translated', () => {
    const fixture = fixtureReference({
      'db/item_db.yml': [
        'Header:', '  Type: ITEM_DB', '  Version: 3', 'Body:', '  - Id: 4999', '    AegisName: Typo_Card', '    Name: Typo Card', '    Type: Card',
        '    Script: |', '      bonus bStr,1;', '      bonus2 bAddDamageClass,99999,40;', ''
      ].join('\n')
    })
    const fixtureReport = new Report()
    const empty = buildNameIndex([])
    const imported = importItems(fixture, fixtureReport, { items: empty, mobs: empty, skills: empty, status: () => null })
    expect(imported.items[0]?.fullyTranslated).toBe(true)
    expect(fixtureReport.toJson().entries).toEqual([
      {
        kind: 'item-script-no-effect',
        file: 'db/item_db.yml',
        id: 4999,
        detail: 'Script: bonus2 bAddDamageClass,99999,40; (monster 99999 is not in the Pre-Renewal monster database)'
      }
    ])
  })

  it('names each bonus on a missing monster or a Renewal-only bonus once (4231, 4251, and 2796/2797 on monsters 2048/2050), and keeps the item fully translated', () => {
    const noEffect = (kind: string): { id: unknown; detail: string }[] => report.ofKind(kind).map((e) => ({ id: e.id, detail: e.detail }))
    const items = noEffect('item-script-no-effect')
    expect(items.map((e) => e.id).sort()).toEqual([2796, 2797, 4231, 4251])
    expect(items.find((e) => e.id === 4231)?.detail).toContain('monster 1900 is not in the Pre-Renewal monster database')
    expect(items.find((e) => e.id === 4251)?.detail).toContain('bonus2 bAddDamageClass,1900')
    expect(item('Increase_Soil_Card')?.fullyTranslated).toBe(true)
    expect(noEffect('pet-script-no-effect')).toHaveLength(3)
    expect(noEffect('pet-script-no-effect')[0]?.detail).toContain('bAtkRate does nothing on a Pre-Renewal server, pc.cpp:4037-4044')
    const comboWarnings = noEffect('combo-script-no-effect')
    expect(comboWarnings).toHaveLength(1)
    expect(comboWarnings[0]?.id).toBe('combo 99')
  })
})

describe('combos and refine', () => {
  it('marks combos with a timed bonus as having inactive effects (Safety Ring-style sets, e.g. 2135 + 2426)', () => {
    const timed = combos.filter((c) => c.effects.some((e) => e.kind === 'timedBonus'))
    expect(timed).toHaveLength(7)
    expect(timed.every((c) => c.hasInactiveEffects)).toBe(true)
    expect(combos.filter((c) => c.hasInactiveEffects)).toHaveLength(7)
    expect(combos.find((c) => c.sets.some((s) => s.includes(2135) && s.includes(2426)))?.hasInactiveEffects).toBe(true)
  })

  it('imports set bonuses with item ids', () => {
    expect(combos.length).toBeGreaterThan(100)
    const dragon = combos.find((c) => c.script === 'bonus2 bAddRace,RC_Dragon,5;')
    expect(dragon?.sets).toHaveLength(3)
    expect(dragon?.effects).toEqual([{ kind: 'physicalDamageVsRace', race: 'Dragon', percent: 5 }])
  })

  it('imports refine tables for armour and the four weapon levels', () => {
    expect(refine.map((t) => `${t.group} ${t.level}`)).toEqual(['Armor 1', 'Weapon 1', 'Weapon 2', 'Weapon 3', 'Weapon 4'])
    const armor = refine.find((t) => t.group === 'Armor')
    expect(armor?.steps[0]).toMatchObject({ level: 1, bonus: 70 })
    const normal = armor?.steps[4]?.costs.find((c) => c.type === 'Normal')
    expect(normal).toMatchObject({ rate: 6000, price: 2000, breakRate: 10000 })
    expect(report.ofKind('refine-unknown-material')).toEqual([])
  })
})
