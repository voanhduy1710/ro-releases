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
})
