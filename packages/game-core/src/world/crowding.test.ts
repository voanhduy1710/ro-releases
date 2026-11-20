import type { Spawn } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createRng } from '../rng.ts'
import { tuning } from '../tuning.ts'
import { crowding, effectiveCount, hasMonsters, pickMonster, searchMs } from './crowding.ts'

const data = loadTestData()
const PORING = 1002

const spawn = (changes: Partial<Spawn>): Spawn => ({
  map: 'test', mobId: PORING, count: 10, x: 0, y: 0, spanX: 0, spanY: 0,
  respawnMs: 0, respawnVarianceMs: 0, boss: false, level: null, ...changes
})

describe('effectiveCount', () => {
  it('is the full count with no respawn timer', () => {
    expect(effectiveCount(spawn({ count: 70 }))).toBe(70)
  })

  it('shrinks with the respawn timer: count × 60 s / (60 s + timer)', () => {
    expect(effectiveCount(spawn({ count: 10, respawnMs: 60_000 }))).toBe(5)
    expect(effectiveCount(spawn({ count: 3, respawnMs: 300_000 }))).toBeCloseTo(0.5, 10)
  })

  it('leaves boss spawns out', () => {
    expect(effectiveCount(spawn({ count: 1, boss: true }))).toBe(0)
  })
})

describe('crowding and searchMs on real maps', () => {
  it('is 140 monsters on 90,798 cells for prt_fild08, which makes 3,820 ms between fights', () => {
    expect(crowding(data, 'prt_fild08')).toBe(140 / 90_798)
    expect(searchMs(data, 'prt_fild08')).toBe(3_820)
  })

  it('counts 89.18 monsters on pay_dun00 and searches 1,446 ms there (the stage 3 plan relies on it)', () => {
    const count = data.spawnsOn('pay_dun00').reduce((sum, s) => sum + effectiveCount(s), 0)
    expect(count).toBeCloseTo(89.18, 2)
    expect(searchMs(data, 'pay_dun00')).toBe(1_446)
  })

  it('stays inside its limits on every map with monsters', () => {
    for (const name of ['prt_fild08', 'pay_dun00', 'in_sphinx4', 'gef_fild10', 'moc_pryd04']) {
      expect(hasMonsters(data, name), name).toBe(true)
      expect(searchMs(data, name)).toBeGreaterThanOrEqual(tuning.searchMinMs)
      expect(searchMs(data, name)).toBeLessThanOrEqual(tuning.searchMaxMs)
    }
  })

  it('has answers for a map without monsters and for a map nobody knows', () => {
    expect(hasMonsters(data, 'prt_in')).toBe(false)
    expect(crowding(data, 'prt_in')).toBe(0)
    expect(searchMs(data, 'prt_in')).toBe(tuning.searchMaxMs)
    expect(crowding(data, 'no_such_map')).toBe(0)
    expect(searchMs(data, 'no_such_map')).toBe(tuning.searchUnknownMs)
  })
})

describe('pickMonster', () => {
  it('picks by share: Poring is 70 of the 140 on prt_fild08, so 7,000 ± 300 of 14,000 rolls', () => {
    const rng = createRng(2026)
    const seen = new Map<number, number>()
    for (let i = 0; i < 14_000; i++) {
      const mobId = pickMonster(data, 'prt_fild08', rng) as number
      seen.set(mobId, (seen.get(mobId) ?? 0) + 1)
    }
    expect(Math.abs((seen.get(PORING) ?? 0) - 7_000)).toBeLessThanOrEqual(300)
    expect([...seen.keys()].sort()).toEqual(data.spawnsOn('prt_fild08').map((s) => s.mobId).sort())
  })

  it('never picks a boss spawn, and gives nothing on a map without monsters', () => {
    const rng = createRng(1)
    const bossMap = data.spawnsOn('moc_pryd04')
    const bosses = new Set(bossMap.filter((s) => s.boss).map((s) => s.mobId))
    const normal = new Set(bossMap.filter((s) => !s.boss).map((s) => s.mobId))
    expect(bosses.size).toBeGreaterThan(0)
    for (let i = 0; i < 3_000; i++) expect(normal.has(pickMonster(data, 'moc_pryd04', rng) as number)).toBe(true)
    expect(pickMonster(data, 'prt_in', rng)).toBeUndefined()
  })

  it('uses exactly one roll', () => {
    const used = createRng(9)
    const expected = createRng(9)
    pickMonster(data, 'prt_fild08', used)
    expected.next()
    expect(used.state()).toBe(expected.state())
  })
})
