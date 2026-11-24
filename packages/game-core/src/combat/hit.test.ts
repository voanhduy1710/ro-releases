import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createRng } from '../rng.ts'
import { cannotDodge, fleeUnderAttack, hitChance, rollHit, rollPerfectDodge, rollToHit } from './hit.ts'
import { monsterCombatant } from './monster.ts'
import { gearWith, highRolls, lowRolls, monsterFighter, noRolls, playerFighter } from './test-kit.ts'

const data = loadTestData()
const ANUBIS = 1098

function anubis() {
  const mob = data.mob(ANUBIS)
  if (mob === undefined) throw new Error('no Anubis in the test data')
  return monsterCombatant(mob, 'm1')
}

describe('hitChance', () => {
  it('is 80 + Hit − Flee: Hit 149 against Anubis (Flee 140) is 89%', () => {
    // 80 + 149 − 140 = 89
    expect(hitChance(playerFighter({ hit: 149 }), anubis())).toBe(89)
  })

  it('is never below 5 or above 100', () => {
    // 80 + 1 − 140 = −59 → 5;  80 + 400 − 140 = 340 → 100
    expect(hitChance(playerFighter({ hit: 1 }), anubis())).toBe(5)
    expect(hitChance(playerFighter({ hit: 400 }), anubis())).toBe(100)
  })

  it('takes 10% off a player’s Flee for the third and every further attacker', () => {
    const monster = monsterFighter({ hit: 100 })
    const target = (attackersCount: number) => playerFighter({ flee: 150, attackersCount })
    // 2 attackers: no penalty. 80 + 100 − 150 = 30
    expect(hitChance(monster, target(2))).toBe(30)
    // 3 attackers: 150 × 90 / 100 = 135. 80 + 100 − 135 = 45
    expect(hitChance(monster, target(3))).toBe(45)
    // 4 attackers: 150 × 80 / 100 = 120. 80 + 100 − 120 = 60
    expect(fleeUnderAttack(target(4))).toBe(120)
    expect(hitChance(monster, target(4))).toBe(60)
    // 12 attackers: 150 × 0 / 100 = 0, never below 1. 80 + 100 − 1 = 179 → 100
    expect(fleeUnderAttack(target(12))).toBe(1)
    expect(fleeUnderAttack(target(30))).toBe(1)
    expect(hitChance(monster, target(12))).toBe(100)
  })

  it('cuts the reduced Flee to a whole number', () => {
    // 133 × 90 / 100 = 119.7 → 119
    expect(fleeUnderAttack(playerFighter({ flee: 133, attackersCount: 3 }))).toBe(119)
  })

  it('does not reduce a monster’s Flee however many attack it', () => {
    expect(fleeUnderAttack(monsterFighter({ flee: 150, attackersCount: 9 }))).toBe(150)
  })

  it('adds the Hit of the ammunition only for a weapon that shoots', () => {
    const arrows = gearWith(['ammo', { kind: 'hit', value: 10 }])
    const bow = playerFighter({ hit: 100, bonuses: arrows, weapon: { atk: 50, level: 1, type: 'Bow', element: 'Neutral', refine: 0 } })
    const sword = playerFighter({ hit: 100, bonuses: arrows, weapon: { atk: 50, level: 1, type: '1hSword', element: 'Neutral', refine: 0 } })
    const target = monsterFighter({ flee: 150 })
    // 80 + 100 − 150 = 30, + 10 with the bow
    expect(hitChance(bow, target)).toBe(40)
    expect(hitChance(sword, target)).toBe(30)
  })
})

describe('rolling', () => {
  it('hits 89% of 100,000 seeded rolls at an 89% chance', () => {
    const attacker = playerFighter({ hit: 149 })
    const target = anubis()
    const rng = createRng(20261121)
    let hits = 0
    for (let i = 0; i < 100_000; i++) if (rollHit(attacker, target, rng) === 'hit') hits++
    expect(hits / 1000).toBeGreaterThan(88.5)
    expect(hits / 1000).toBeLessThan(89.5)
  })

  it('rolls 0 to 99 and hits below the chance', () => {
    const target = monsterFighter({ flee: 100 })
    // 80 + 119 − 100 = 99: the highest roll, 99, is the one miss in a hundred
    expect(rollToHit(playerFighter({ hit: 119 }), target, highRolls)).toBe(false)
    expect(rollToHit(playerFighter({ hit: 120 }), target, highRolls)).toBe(true)
    // 5% floor: the lowest roll still hits
    expect(rollToHit(playerFighter({ hit: 1 }), monsterFighter({ flee: 999 }), lowRolls)).toBe(true)
  })

  it('always hits a stoned, frozen, stunned or sleeping defender without a roll, but not one in StoneWait (battle.cpp:3250, review M3)', () => {
    const attacker = playerFighter({ hit: 1 })
    for (const name of ['Stone', 'Freeze', 'Stun', 'Sleep']) {
      const target = monsterFighter({ flee: 999, statuses: { [name]: { level: 1, endsAtMs: 10_000 } } })
      expect(cannotDodge(target)).toBe(true)
      expect(rollToHit(attacker, target, noRolls)).toBe(true)
    }
    const waiting = monsterFighter({ flee: 999, statuses: { StoneWait: { level: 1, endsAtMs: 10_000 } } })
    expect(cannotDodge(waiting)).toBe(false)
    expect(rollToHit(attacker, waiting, highRolls)).toBe(false)
  })

  it('checks perfect dodge first, in tenths of a percent, and only for a defender who has it', () => {
    const attacker = monsterFighter({ hit: 999 })
    expect(rollHit(attacker, playerFighter({ perfectDodge: 1 }), lowRolls)).toBe('perfectDodge')
    // The highest roll is 999, which is not below 999.
    expect(rollHit(attacker, playerFighter({ perfectDodge: 999 }), highRolls)).toBe('hit')
    expect(rollPerfectDodge(monsterFighter(), noRolls)).toBe(false)

    const lucky = playerFighter({ perfectDodge: 110 })
    const rng = createRng(7)
    let dodged = 0
    for (let i = 0; i < 100_000; i++) if (rollPerfectDodge(lucky, rng)) dodged++
    // 110 / 1000 = 11%
    expect(dodged / 1000).toBeGreaterThan(10.5)
    expect(dodged / 1000).toBeLessThan(11.5)
  })

  it('lets a perfect-hit bonus skip the Flee check: the highest plain bonus plus every stacking one', () => {
    const gear = gearWith(
      { kind: 'perfectHitPercent', percent: 20 },
      { kind: 'perfectHitPercent', percent: 30 },
      { kind: 'perfectHitAddPercent', percent: 25 },
      { kind: 'perfectHitAddPercent', percent: 25 }
    )
    const attacker = playerFighter({ hit: 1, bonuses: gear })
    const target = monsterFighter({ flee: 999 })
    // 30 + 25 + 25 = 80% perfect hit; the other 20% fall back to the 5% floor: 80 + 20 × 5% = 81%
    const rng = createRng(99)
    let hits = 0
    for (let i = 0; i < 100_000; i++) if (rollToHit(attacker, target, rng)) hits++
    expect(hits / 1000).toBeGreaterThan(80.5)
    expect(hits / 1000).toBeLessThan(81.5)
  })
})
