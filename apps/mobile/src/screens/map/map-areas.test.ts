import { expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { mapRegion, mapRegionName } from './map-areas.ts'

it('names all areas with monster spawns, including disconnected prefix fallbacks', () => {
  const data = getGameData()
  const regions = new Set(data.maps().filter(m => data.spawnsOn(m.name).length).map(m => mapRegion(data, m.name)))
  for (const region of regions) {
    expect(mapRegionName(region)).not.toBe(region)
    expect(mapRegionName(region)).not.toBe('Other areas')
  }
  expect(mapRegionName('alde')).toBe('Al De Baran')
  expect(mapRegionName('arug')).toBe('Arunafeltz')
})
