import { describe, expect, it } from 'vitest'
import { createRng } from '../rng.ts'
import type { CombatantWeapon } from '../state/types.ts'
import { criticalChance, rollCritical } from './critical.ts'
import { gearWith, highRolls, lowRolls, monsterFighter, noRolls, playerFighter } from './test-kit.ts'

const LUK_33 = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 33 }
const BOW: CombatantWeapon = { atk: 50, level: 1, type: 'Bow', element: 'Neutral', refine: 0 }
const SWORD: CombatantWeapon = { atk: 50, level: 1, type: '1hSword', element: 'Neutral', refine: 0 }

describe('criticalChance (tenths of a percent)', () => {
  it('is the attacker’s critical minus twice the target’s LUK', () => {
    // 110 − 33 × 2 = 44, which is 4.4%
    expect(criticalChance(playerFighter({ critical: 110 }), monsterFighter({ stats: LUK_33 }))).toBe(44)
  })

  it('is never below 0', () => {
    // 10 − 66 = −56 → 0
    expect(criticalChance(playerFighter({ critical: 10 }), monsterFighter({ stats: LUK_33 }))).toBe(0)
  })

  it('is 0 for a fighter that cannot crit, and nothing is rolled', () => {
    const monster = monsterFighter({ critical: 0 })
    expect(criticalChance(monster, playerFighter())).toBe(0)
    expect(rollCritical(monster, playerFighter(), noRolls)).toBe(false)
  })

  it('takes three times the LUK when something that is not a player attacks a player', () => {
    const mercenary = monsterFighter({ kind: 'mercenary', critical: 200 })
    // 200 − 33 × 3 = 101
    expect(criticalChance(mercenary, playerFighter({ stats: LUK_33 }))).toBe(101)
    // against a monster it stays × 2: 200 − 66 = 134
    expect(criticalChance(mercenary, monsterFighter({ stats: LUK_33 }))).toBe(134)
  })

  it('adds gear’s critical against the target’s race, in percent', () => {
    const gear = gearWith({ kind: 'critVsRace', race: 'Undead', value: 9 }, { kind: 'critVsRace', race: 'Demon', value: 5 })
    const attacker = playerFighter({ critical: 110, bonuses: gear })
    // 110 + 9 × 10 − 66 = 134
    expect(criticalChance(attacker, monsterFighter({ race: 'Undead', stats: LUK_33 }))).toBe(134)
    expect(criticalChance(attacker, monsterFighter({ race: 'Plant', stats: LUK_33 }))).toBe(44)
  })

  it('adds the ammunition’s critical and the ranged critical bonus only when shooting', () => {
    const gear = gearWith(['ammo', { kind: 'crit', value: 3 }], { kind: 'critRanged', value: 4 })
    const target = monsterFighter({ stats: LUK_33 })
    // 110 + (3 + 4) × 10 − 66 = 114
    expect(criticalChance(playerFighter({ critical: 110, bonuses: gear, weapon: BOW }), target)).toBe(114)
    expect(criticalChance(playerFighter({ critical: 110, bonuses: gear, weapon: SWORD }), target)).toBe(44)
  })

  it('is cut by a defending player’s critical defence', () => {
    const mercenary = monsterFighter({ kind: 'mercenary', critical: 200 })
    const target = playerFighter({ stats: LUK_33, bonuses: gearWith({ kind: 'critDefense', percent: 30 }) })
    // (200 − 99) × 70 / 100 = 70.7 → 70
    expect(criticalChance(mercenary, target)).toBe(70)
  })
})

describe('rollCritical', () => {
  it('rolls 0 to 999 and crits below the chance', () => {
    const target = monsterFighter({ stats: LUK_33 })
    expect(rollCritical(playerFighter({ critical: 110 }), target, lowRolls)).toBe(true)
    expect(rollCritical(playerFighter({ critical: 110 }), target, highRolls)).toBe(false)
    // chance 0: even the lowest roll is not below it
    expect(rollCritical(playerFighter({ critical: 10 }), target, lowRolls)).toBe(false)
  })

  it('crits 4.4% of 100,000 seeded rolls at a chance of 44', () => {
    const attacker = playerFighter({ critical: 110 })
    const target = monsterFighter({ stats: LUK_33 })
    const rng = createRng(1234)
    let crits = 0
    for (let i = 0; i < 100_000; i++) if (rollCritical(attacker, target, rng)) crits++
    expect(crits / 1000).toBeGreaterThan(4.1)
    expect(crits / 1000).toBeLessThan(4.7)
  })
})
