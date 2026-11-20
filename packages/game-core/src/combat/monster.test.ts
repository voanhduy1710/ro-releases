import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createRng } from '../rng.ts'
import { monsterCombatant } from './monster.ts'

const data = loadTestData()

function mobWithId(id: number) {
  const mob = data.mob(id)
  if (mob === undefined) throw new Error(`missing monster ${id}`)
  return mob
}

const ANUBIS = 1098
const PORING = 1002

describe('monsterCombatant', () => {
  it('builds Anubis from the data', () => {
    const anubis = monsterCombatant(mobWithId(ANUBIS), 'm1')
    expect(anubis).toMatchObject({
      kind: 'monster', id: 'm1', mobId: ANUBIS, level: 75, hp: 38000, maxHp: 38000,
      hit: 152, flee: 140, def: 25, def2: 10, mdef: 31, mdef2: 87,
      atkMin: 530, atkMax: 1697, baseAtk: 0, critical: 0, perfectDodge: 0,
      attackDelayMs: 1250, attackMotionMs: 768, attackRangeCells: 1,
      element: 'Undead', elementLevel: 2, race: 'Demihuman', size: 'Large', monsterClass: 'Normal',
      attackersCount: 0
    })
    expect(anubis.weapon).toEqual({ atk: 1697, level: 0, type: 'Fist', element: 'Neutral', refine: 0 })
    expect(anubis.leftWeapon).toBeNull()
  })

  it('computes magic attack from INT as the reference does', () => {
    const anubis = monsterCombatant(mobWithId(ANUBIS), 'm1')
    // INT 82: 82 + (82/7)^2 = 82 + 121, and 82 + (82/5)^2 = 82 + 256
    expect([anubis.matkMin, anubis.matkMax]).toEqual([203, 338])
  })

  it('builds Poring from the data', () => {
    const poring = monsterCombatant(mobWithId(PORING), 'm2')
    expect(poring).toMatchObject({
      level: 1, hp: 50, hit: 7, flee: 2, def: 0, def2: 1, mdef: 5, mdef2: 0,
      atkMin: 7, atkMax: 10, matkMin: 0, matkMax: 0,
      attackDelayMs: 1872, attackMotionMs: 672, element: 'Water', elementLevel: 1, race: 'Plant', size: 'Medium'
    })
  })

  it('gives each instance its own id and shares no mutable parts', () => {
    const mob = mobWithId(PORING)
    const a = monsterCombatant(mob, 'm1')
    const b = monsterCombatant(mob, 'm2')
    expect(a.id).not.toBe(b.id)
    expect(a.stats).not.toBe(mob.stats)
    expect(a.statuses).not.toBe(b.statuses)
  })

  it('hits a player with flee 179 about 53% of the time (80 + 152 - 179)', () => {
    const anubis = monsterCombatant(mobWithId(ANUBIS), 'm1')
    const chance = 80 + anubis.hit - 179
    expect(chance).toBe(53)
    const rng = createRng(7)
    let hits = 0
    for (let i = 0; i < 100000; i++) if (rng.int(0, 99) < chance) hits++
    expect(hits / 100000).toBeGreaterThan(0.52)
    expect(hits / 100000).toBeLessThan(0.54)
  })
})
