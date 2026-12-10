import { farmableMaps, isTown } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { readableMapName } from '../../data/map-name-table.ts'
import { getGameData } from '../../data/game-data.ts'
import { difficultyOn, mapRows, tripText } from './map-rows.ts'

const data = getGameData()
const nameOf = (map: string) => readableMapName(map) ?? map
const rows = (from = 'prontera', level = 1, query = '') => mapRows(data, { from, level, query, nameOf })

describe('mapRows', () => {
  it('lists every farmable map and no town', () => {
    const all = rows()
    expect(all).toHaveLength(farmableMaps(data).length)
    expect(all.some((row) => isTown(data, row.map))).toBe(false)
  })

  it('shows Prontera Field 08 with a Poring and two minutes from Prontera', () => {
    const row = rows().find((r) => r.map === 'prt_fild08')
    expect(row).toMatchObject({ name: 'Prontera Field 08', reachable: true, hops: 1, travelMs: 120_000 })
    expect(row?.monsters.some((m) => m.name === 'Poring' && m.level === 1 && m.element === 'Water')).toBe(true)
    expect(tripText(row?.travelMs ?? 0)).toBe('2 min')
  })

  it('puts reachable maps first, nearest first, and greys out the rest', () => {
    const all = rows()
    const firstGrey = all.findIndex((r) => !r.reachable)
    expect(firstGrey).toBeGreaterThan(0)
    expect(all.slice(firstGrey).every((r) => !r.reachable && r.travelMs === null && r.hops === null)).toBe(true)
    const times = all.slice(0, firstGrey).map((r) => r.travelMs as number)
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })

  it('narrows by map name, code or monster name', () => {
    expect(rows('prontera', 1, 'payon cave').every((r) => r.name.includes('Payon Cave'))).toBe(true)
    expect(rows('prontera', 1, 'PRT_FILD08')).toHaveLength(1)
    expect(rows('prontera', 1, 'poring').some((r) => r.map === 'prt_fild08')).toBe(true)
    expect(rows('prontera', 1, 'zzzz')).toEqual([])
    expect(rows('prontera', 1, 'Jellopy').some(r => r.map === 'prt_fild08')).toBe(true)
  })

  it('judges difficulty from the monsters against the level', () => {
    expect(difficultyOn(data, 'prt_fild08', 1)).toBe('fair')
    expect(difficultyOn(data, 'prt_fild08', 30)).toBe('easy')
    expect(difficultyOn(data, 'in_sphinx4', 10)).toBe('deadly')
  })

  it('sorts nearest first by default: the first row is the closest map, ties go easy to deadly', () => {
    const all = rows('prt_fild08', 30)
    const reach = all.filter((r) => r.reachable)
    expect(reach[0]?.travelMs).toBe(Math.min(...reach.map((r) => r.travelMs as number)))
    const rank = (r: (typeof all)[number]) => (r.difficulty === null ? 4 : { easy: 0, fair: 1, hard: 2, deadly: 3 }[r.difficulty])
    const byTime = new Map<number, number[]>()
    for (const r of reach) byTime.set(r.travelMs!, [...(byTime.get(r.travelMs!) ?? []), rank(r)])
    // A real tie exists in the data (several maps at one distance with different difficulty), and each tie group is easy-to-deadly.
    expect([...byTime.values()].some((ranks) => new Set(ranks).size > 1)).toBe(true)
    for (const ranks of byTime.values()) expect(ranks).toEqual([...ranks].sort((x, y) => x - y))
    expect(all.findIndex((r) => !r.reachable)).toBeGreaterThan(0)
  })

  it('suited keeps only easy and fair maps for the leader', () => {
    const all = mapRows(data, { from: 'prt_fild08', level: 10, nameOf })
    expect(all.some((r) => r.difficulty === 'hard' || r.difficulty === 'deadly')).toBe(true)
    const suited = mapRows(data, { from: 'prt_fild08', level: 10, nameOf, suited: true })
    expect(suited.length).toBeGreaterThan(0)
    expect(suited.length).toBeLessThan(all.length)
    expect(suited.every((r) => r.difficulty === 'easy' || r.difficulty === 'fair')).toBe(true)
  })

  it('area sort keeps the old order and rows carry a level range', () => {
    const near = rows('prontera', 1)
    const area = mapRows(data, { from: 'prontera', level: 1, nameOf, sort: 'area' })
    const old = [...near].sort((a, b) => Number(b.reachable) - Number(a.reachable) || (a.travelMs ?? 0) - (b.travelMs ?? 0) || a.name.localeCompare(b.name))
    expect(area.map((r) => r.map)).toEqual(old.map((r) => r.map))
    const row = near.find((r) => r.map === 'prt_fild08')
    expect(row?.levelMin).toBeLessThanOrEqual(row?.levelMax ?? 0)
    expect(row?.levelMin).toBe(1)
  })
})
