import { dropChance, killExp, type Settings } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { chanceText } from '../character/job-change-view.ts'
import { mapDetails } from './map-details.ts'

const data = getGameData()
const PORING = 1002
const rates = (expRate: number, dropRate: number): Settings => ({ expRate, dropRate, debug: false })

describe('mapDetails', () => {
  it('lists every drop of Poring on prt_fild08 with its chance in %', () => {
    const poring = mapDetails(data, 'prt_fild08').monsters.find((m) => m.id === PORING)
    expect(poring).toBeDefined()
    const mob = data.mob(PORING)!
    expect(poring!.drops.map((d) => d.itemId)).toEqual(mob.drops.filter((d) => data.item(d.itemId) !== undefined).map((d) => d.itemId))
    expect(poring!.drops.length).toBeGreaterThan(3)
    for (const drop of poring!.drops) {
      expect(drop.chance).toMatch(/%$/)
      expect(drop.name).toBe(data.item(drop.itemId)!.name)
    }
    // Jellopy, 70% in the real game.
    expect(poring!.drops.find((d) => d.itemId === 909)?.chance).toBe('70%')
    // Poring Card.
    const card = poring!.drops.find((d) => d.itemId === 4001)
    expect(card?.card).toBe(true)
    expect(card?.chance).toBe('0.01%')
    expect(poring!.drops.filter((d) => d.card)).toHaveLength(1)
  })

  it('gives exp at the current rate: base × rate, cut to whole points, as the engine pays', () => {
    const mob = data.mob(PORING)!
    const at = (expRate: number) => mapDetails(data, 'prt_fild08', rates(expRate, 100)).monsters.find((m) => m.id === PORING)!
    expect(at(100).expAtRate).toEqual({ base: mob.baseExp, job: mob.jobExp })
    expect(at(300).expAtRate.base).toBe(mob.baseExp * 3)
    expect(at(300).expAtRate.job).toBe(mob.jobExp * 3)
    expect(at(250).expAtRate).toEqual(killExp(mob, rates(250, 100)))
  })

  it('adjusts drop chances by the drop rate with the engine formula (cap 100%, at least 0.01%)', () => {
    const mob = data.mob(PORING)!
    const poring = mapDetails(data, 'prt_fild08', rates(100, 200)).monsters.find((m) => m.id === PORING)!
    // Lines in data order (an item can have two lines, as Poring's Apple).
    const lines = mob.drops.filter((d) => data.item(d.itemId) !== undefined)
    for (const [i, drop] of poring.drops.entries()) {
      const line = lines[i]!
      expect(drop.itemId).toBe(line.itemId)
      expect(drop.chance, String(i)).toBe(chanceText(dropChance(line.rate, mob, rates(100, 200))))
    }
    expect(poring.drops.find((d) => d.itemId === 909)?.chance).toBe('100%')
    expect(poring.drops.find((d) => d.itemId === 4001)?.chance).toBe('0.02%')
  })

  it('tags each monster aggressive, assist or passive from its mode flags', () => {
    const details = mapDetails(data, 'prt_fild08')
    expect(details.monsters.find((m) => m.id === PORING)!.behaviour).toBe('passive')
    for (const monster of details.monsters) {
      const behavior = data.mob(monster.id)!.behavior
      expect(monster.behaviour).toBe(behavior.aggressive ? 'aggressive' : behavior.assist ? 'assist' : 'passive')
    }
    const aggressive = mapDetails(data, 'moc_fild17').monsters.concat(mapDetails(data, 'pay_dun00').monsters)
    expect(aggressive.some((m) => m.behaviour === 'aggressive' || m.behaviour === 'assist')).toBe(true)
  })
})
