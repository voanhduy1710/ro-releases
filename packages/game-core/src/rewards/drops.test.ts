import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createRng } from '../rng.ts'
import type { Settings } from '../state/types.ts'
import { dropChance, rollDrops } from './drops.ts'

const data = loadTestData()
const settings = (dropRate: number): Settings => ({ expRate: 100, dropRate, debug: false })

function mob(id: number) {
  const found = data.mob(id)
  if (found === undefined) throw new Error(`missing monster ${id}`)
  return found
}

const SACRED_MASQUE = 1045
const ANUBIS_CARD = 4138

describe('dropChance', () => {
  const anubis = mob(1098)

  it('scales by the drop rate setting', () => {
    expect(dropChance(4365, anubis, settings(100))).toBe(4365)
    expect(dropChance(105, anubis, settings(200))).toBe(210)
  })

  it('never goes above 100% however high the setting is', () => {
    expect(dropChance(4365, anubis, settings(50000))).toBe(10000)
    expect(dropChance(1, anubis, settings(50000))).toBe(500)
    expect(dropChance(1, anubis, settings(100000000))).toBe(10000)
  })

  it('never goes below 0.01%', () => {
    expect(dropChance(1, anubis, settings(50))).toBe(1)
  })
})

describe('rollDrops', () => {
  const anubis = mob(1098)

  it('drops everything at a huge rate, one of each, in the data order', () => {
    const drops = rollDrops(anubis, settings(1000000), createRng(1))
    expect(drops.map((d) => d.itemId)).toEqual(anubis.drops.map((line) => line.itemId))
    expect(drops.every((d) => d.amount === 1)).toBe(true)
  })

  it('is repeatable from a seed and does not change the monster', () => {
    const copy = JSON.stringify(anubis)
    expect(rollDrops(anubis, settings(100), createRng(5))).toEqual(rollDrops(anubis, settings(100), createRng(5)))
    expect(JSON.stringify(anubis)).toBe(copy)
  })

  it('matches the data rates over 1,000,000 kills', () => {
    const rng = createRng(20261121)
    let masque = 0
    let card = 0
    for (let i = 0; i < 1_000_000; i++) {
      for (const drop of rollDrops(anubis, settings(100), rng)) {
        if (drop.itemId === SACRED_MASQUE) masque++
        else if (drop.itemId === ANUBIS_CARD) card++
      }
    }
    expect(masque / 1_000_000).toBeGreaterThan(0.4345)
    expect(masque / 1_000_000).toBeLessThan(0.4385)
    expect(card).toBeGreaterThan(60)
    expect(card).toBeLessThan(150)
  })
})
