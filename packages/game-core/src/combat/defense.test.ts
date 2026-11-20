import { describe, expect, it } from 'vitest'
import type { CombatantWeapon } from '../state/types.ts'
import { applyDefense, defenseMode, rollDefense } from './defense.ts'
import { gearWith, highRolls, lowRolls, monsterFighter, playerFighter } from './test-kit.ts'

const SWORD: CombatantWeapon = { atk: 100, level: 1, type: '1hSword', element: 'Neutral', refine: 0 }
const DAGGER: CombatantWeapon = { atk: 60, level: 1, type: 'Dagger', element: 'Neutral', refine: 0 }
const NORMAL = { critical: false, rightHanded: true, skillIgnoresDefense: false }

describe('rollDefense, monster being hit', () => {
  it('has no random part below VIT 20', () => {
    const target = monsterFighter({ def: 25, def2: 10 })
    // (10 / 20)² = 0: soft defence is exactly 10
    expect(rollDefense(playerFighter(), target, lowRolls)).toEqual({ hard: 25, soft: 10 })
    expect(rollDefense(playerFighter(), target, highRolls)).toEqual({ hard: 25, soft: 10 })
  })

  it('adds 0 up to (VIT/20)² − 1', () => {
    const target = monsterFighter({ def: 40, def2: 42 })
    // (42 / 20)² = 2² = 4: 42 + 0 … 42 + 3
    expect(rollDefense(playerFighter(), target, lowRolls).soft).toBe(42)
    expect(rollDefense(playerFighter(), target, highRolls).soft).toBe(45)
  })

  it('counts hard defence above 100 as 100 and keeps a negative one', () => {
    expect(rollDefense(playerFighter(), monsterFighter({ def: 120 }), lowRolls).hard).toBe(100)
    expect(rollDefense(playerFighter(), monsterFighter({ def: -20 }), lowRolls).hard).toBe(-20)
  })

  it('is not weakened by the number of attackers', () => {
    const target = monsterFighter({ def: 50, def2: 10, attackersCount: 9 })
    expect(rollDefense(playerFighter(), target, lowRolls)).toEqual({ hard: 50, soft: 10 })
  })

  it('loses the percentage that gear ignores by race and class, from both parts', () => {
    const gear = gearWith(
      { kind: 'ignoreDefPercentVsRace', race: 'Demon', percent: 30 },
      { kind: 'ignoreDefPercentVsClass', class: 'Boss', percent: 20 }
    )
    const attacker = playerFighter({ bonuses: gear })
    // 30 + 20 = 50%: 25 − 25×50/100 = 25 − 12 = 13;  10 − 10×50/100 = 5
    const boss = monsterFighter({ def: 25, def2: 10, race: 'Demon', monsterClass: 'Boss' })
    expect(rollDefense(attacker, boss, lowRolls)).toEqual({ hard: 13, soft: 5 })
    // Only the race matches: 30%: 25 − 7 = 18;  10 − 3 = 7
    const demon = monsterFighter({ def: 25, def2: 10, race: 'Demon' })
    expect(rollDefense(attacker, demon, lowRolls)).toEqual({ hard: 18, soft: 7 })
  })
})

describe('rollDefense, player being hit', () => {
  it('is VIT×3/10 + rnd(0, VIT²/150 − VIT×3/10 − 1) + VIT/2', () => {
    const target = playerFighter({ def: 40, def2: 60 })
    // 60×3/10 = 18;  60²/150 = 24;  24 − 18 − 1 = 5;  60/2 = 30  →  18 + 0…5 + 30
    expect(rollDefense(monsterFighter(), target, lowRolls)).toEqual({ hard: 40, soft: 48 })
    expect(rollDefense(monsterFighter(), target, highRolls)).toEqual({ hard: 40, soft: 53 })
  })

  it('has no random part while VIT²/150 is not above VIT×3/10 + 1', () => {
    const target = playerFighter({ def2: 10 })
    // 10×3/10 = 3;  10²/150 = 0;  max(0, 0 − 3 − 1) = 0;  10/2 = 5  →  8
    expect(rollDefense(monsterFighter(), target, highRolls).soft).toBe(8)
  })

  it('at VIT 99', () => {
    const target = playerFighter({ def: 99, def2: 99 })
    // 99×3/10 = 29;  99²/150 = 9801/150 = 65;  65 − 29 − 1 = 35;  99/2 = 49  →  78 … 113
    expect(rollDefense(monsterFighter(), target, lowRolls)).toEqual({ hard: 99, soft: 78 })
    expect(rollDefense(monsterFighter(), target, highRolls)).toEqual({ hard: 99, soft: 113 })
  })

  it('loses 5% of both parts for the third and every further attacker', () => {
    const target = (attackersCount: number) => playerFighter({ def: 50, def2: 60, attackersCount })
    // 2 attackers: nothing lost
    expect(rollDefense(monsterFighter(), target(2), lowRolls)).toEqual({ hard: 50, soft: 48 })
    // 4 attackers: 10% lost: hard 45; VIT 54: 54×3/10 = 16; 54²/150 = 19; 19 − 16 − 1 = 2; 54/2 = 27 → 43 … 45
    expect(rollDefense(monsterFighter(), target(4), lowRolls)).toEqual({ hard: 45, soft: 43 })
    expect(rollDefense(monsterFighter(), target(4), highRolls)).toEqual({ hard: 45, soft: 45 })
  })

  it('counts 22 attackers at most, where nothing is left; soft defence is worked out from at least 1', () => {
    // 22 attackers: 100 − 20 × 5 = 0%: hard 0, VIT 0 → 1: 1×3/10 = 0; 0; 1/2 = 0 → 0
    expect(rollDefense(monsterFighter(), playerFighter({ def: 50, def2: 60, attackersCount: 22 }), highRolls)).toEqual({ hard: 0, soft: 0 })
    expect(rollDefense(monsterFighter(), playerFighter({ def: 50, def2: 60, attackersCount: 40 }), highRolls)).toEqual({ hard: 0, soft: 0 })
  })
})

describe('applyDefense', () => {
  it('takes the percentage off first, then the soft part', () => {
    // 110 × 75 / 100 = 82.5 → 82;  82 − 10 = 72   (not 110 − 10 = 100 → 75)
    expect(applyDefense(110, { hard: 25, soft: 10 }, 'reduce')).toBe(72)
  })

  it('with defence 0 only the soft part counts; with 99 one hundredth is left before it', () => {
    expect(applyDefense(110, { hard: 0, soft: 10 }, 'reduce')).toBe(100)
    // 110 × 1 / 100 = 1;  1 − 10 = −9: the floor of 1 comes later, after the refine attack
    expect(applyDefense(110, { hard: 99, soft: 10 }, 'reduce')).toBe(-9)
    expect(applyDefense(110, { hard: 100, soft: 0 }, 'reduce')).toBe(0)
  })

  it('adds damage when hard defence is negative', () => {
    // 110 × 120 / 100 = 132
    expect(applyDefense(110, { hard: -20, soft: 0 }, 'reduce')).toBe(132)
  })

  it('does nothing when defence is ignored', () => {
    expect(applyDefense(110, { hard: 99, soft: 50 }, 'ignore')).toBe(110)
  })

  it('turns defence into a multiplier when the attack pierces', () => {
    // 110 × (25 + 10) / 100 = 38.5 → 38
    expect(applyDefense(110, { hard: 25, soft: 10 }, 'pierce')).toBe(38)
  })
})

describe('defenseMode', () => {
  const target = monsterFighter({ race: 'Demon', element: 'Dark', monsterClass: 'Boss' })

  it('reduces by default', () => {
    expect(defenseMode(playerFighter(), target, 'right', NORMAL)).toBe('reduce')
  })

  it('ignores defence on a critical, whatever the gear', () => {
    const icePick = playerFighter({ bonuses: gearWith({ kind: 'defRatioDamageVsRace', race: 'All' }) })
    expect(defenseMode(icePick, target, 'right', { ...NORMAL, critical: true })).toBe('ignore')
  })

  it('ignores defence for a skill flagged to', () => {
    expect(defenseMode(playerFighter(), target, 'right', { ...NORMAL, skillIgnoresDefense: true })).toBe('ignore')
  })

  it('ignores defence with gear against the target’s race, element or class', () => {
    for (const bonus of [
      { kind: 'ignoreDefVsRace', race: 'Demon' },
      { kind: 'ignoreDefVsRace', race: 'All' },
      { kind: 'ignoreDefVsElement', element: 'Dark' },
      { kind: 'ignoreDefVsClass', class: 'Boss' }
    ] as const) {
      expect(defenseMode(playerFighter({ bonuses: gearWith(bonus) }), target, 'right', NORMAL)).toBe('ignore')
    }
    const wrongRace = playerFighter({ bonuses: gearWith({ kind: 'ignoreDefVsRace', race: 'Plant' }) })
    expect(defenseMode(wrongRace, target, 'right', NORMAL)).toBe('reduce')
  })

  it('pierces with defence-ratio gear, and ignoring wins over piercing', () => {
    const icePick = gearWith({ kind: 'defRatioDamageVsClass', class: 'Boss' })
    expect(defenseMode(playerFighter({ bonuses: icePick }), target, 'right', NORMAL)).toBe('pierce')
    const both = gearWith({ kind: 'defRatioDamageVsClass', class: 'Boss' }, { kind: 'ignoreDefVsRace', race: 'Demon' })
    expect(defenseMode(playerFighter({ bonuses: both }), target, 'right', NORMAL)).toBe('ignore')
  })

  it('hands a left-hand weapon’s rule to the right hand, and leaves the left hand without it', () => {
    const gear = gearWith(['leftWeapon', { kind: 'ignoreDefVsRace', race: 'Demon' }])
    const dual = playerFighter({ bonuses: gear, weapon: SWORD, leftWeapon: DAGGER })
    expect(defenseMode(dual, target, 'right', NORMAL)).toBe('ignore')
    expect(defenseMode(dual, target, 'left', NORMAL)).toBe('reduce')
  })

  it('keeps the rule on the left hand when the right hand holds nothing', () => {
    const gear = gearWith(['leftWeapon', { kind: 'defRatioDamageVsRace', race: 'Demon' }])
    const leftOnly = playerFighter({ bonuses: gear, leftWeapon: DAGGER })
    const attack = { ...NORMAL, rightHanded: false }
    expect(defenseMode(leftOnly, target, 'left', attack)).toBe('pierce')
    expect(defenseMode(leftOnly, target, 'right', attack)).toBe('reduce')
  })

  it('does not give the left hand the rules of ordinary gear', () => {
    const gear = gearWith({ kind: 'ignoreDefVsRace', race: 'Demon' })
    const dual = playerFighter({ bonuses: gear, weapon: SWORD, leftWeapon: DAGGER })
    expect(defenseMode(dual, target, 'left', NORMAL)).toBe('reduce')
  })
})
