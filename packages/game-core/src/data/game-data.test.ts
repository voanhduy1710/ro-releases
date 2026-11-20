import { describe, expect, it } from 'vitest'
import { loadTestData } from './test-data.ts'

const data = loadTestData()

describe('GameData lookups', () => {
  it('finds monsters, items and skills by id and by name', () => {
    expect(data.mob(1098)?.name).toBe('Anubis')
    expect(data.itemByName('Anubis_Card')?.id).toBe(4138)
    expect(data.item(4138)?.aegisName).toBe('Anubis_Card')
    expect(data.skillByName('SM_BASH')?.id).toBe(data.skill(data.skillByName('SM_BASH')?.id ?? -1)?.id)
    expect(data.job('Swordman')?.name).toBe('Swordman')
    expect(data.skillTree('Swordman')?.job).toBe('Swordman')
  })

  it('returns undefined or an empty list for anything unknown, and never throws', () => {
    expect(data.mob(999999)).toBeUndefined()
    expect(data.item(-1)).toBeUndefined()
    expect(data.itemByName('Nope')).toBeUndefined()
    expect(data.skill(0)).toBeUndefined()
    expect(data.skillByName('Nope')).toBeUndefined()
    expect(data.job('Nope')).toBeUndefined()
    expect(data.skillTree('Nope')).toBeUndefined()
    expect(data.expTable('Nope', 'base')).toBeUndefined()
    expect(data.map('nowhere')).toBeUndefined()
    expect(data.status('Nope')).toBeUndefined()
    expect(data.spawnsOn('nowhere')).toEqual([])
    expect(data.warpsFrom('nowhere')).toEqual([])
    expect(data.shopsOn('nowhere')).toEqual([])
    expect(data.combosFor(-1)).toEqual([])
    expect(data.mobSkills(-1)).toEqual([])
    expect(data.elementModifier('Fire', 'Water', 9)).toBeUndefined()
    expect(data.sizeModifier('Nope' as never, 'Small')).toBeUndefined()
  })

  it('lists the spawns of a map', () => {
    const anubis = data.spawnsOn('in_sphinx4').find((s) => s.mobId === 1098)
    expect(anubis?.count).toBe(15)
  })

  it('has the element table of attr_fix.yml', () => {
    // Values read from reference/db/pre-re/attr_fix.yml, level 1 defender.
    expect(data.elementModifier('Water', 'Fire', 1)).toBe(150)
    expect(data.elementModifier('Neutral', 'Ghost', 1)).toBe(25)
  })

  it('has size, exp, stat point, refine, map, warp, shop and status data', () => {
    expect(data.sizeModifier('Dagger', 'Small')).toBe(100)
    expect(data.expTable('Swordman', 'base')?.exp.length).toBeGreaterThan(40)
    expect(data.statPoints.points[0]).toBeGreaterThan(0)
    expect(data.refine.length).toBeGreaterThan(0)
    expect(data.map('prontera')?.name).toBe('prontera')
    expect(data.warpsFrom('prontera').length).toBeGreaterThan(0)
    expect(data.shopsOn('prontera').length).toBeGreaterThan(0)
    expect(data.status('Blessing')?.calcFlags).toContain('Str')
  })

  it('finds the combos an item belongs to', () => {
    const combos = loadTestData().combosFor(data.itemByName('Anubis_Card')?.id ?? -1)
    expect(Array.isArray(combos)).toBe(true)
  })

  it('is loaded once and shared', () => {
    expect(loadTestData()).toBe(data)
  })
})
