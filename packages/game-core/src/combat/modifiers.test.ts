import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import type { CombatantWeapon } from '../state/types.ts'
import { attackerCardFix, defenderCardFix, elementFix } from './modifiers.ts'
import type { PhysicalAttack } from './modifiers.ts'
import { monsterCombatant } from './monster.ts'
import { gearWith, monsterFighter, playerFighter } from './test-kit.ts'

const data = loadTestData()
const ORC_WARRIOR = 1023

const MELEE: PhysicalAttack = { kind: { range: 'melee', type: 'weapon', skill: false }, ignoreElement: false }
const RANGED: PhysicalAttack = { kind: { range: 'ranged', type: 'weapon', skill: false }, ignoreElement: false }
const SWORD: CombatantWeapon = { atk: 100, level: 1, type: '1hSword', element: 'Neutral', refine: 0 }
const DAGGER: CombatantWeapon = { atk: 60, level: 1, type: 'Dagger', element: 'Neutral', refine: 0 }
const BOW: CombatantWeapon = { atk: 50, level: 1, type: 'Bow', element: 'Neutral', refine: 0 }

function orcWarrior() {
  const mob = data.mob(ORC_WARRIOR)
  if (mob === undefined) throw new Error('no Orc Warrior in the test data')
  return monsterCombatant(mob, 'm1')
}

describe('elementFix', () => {
  it('multiplies by the table’s percentage and cuts the fraction off', () => {
    // Fire against Earth level 1 is 150%: 72 × 150 / 100 = 108;  73 × 150 / 100 = 109.5 → 109
    const earth = monsterFighter({ element: 'Earth', elementLevel: 1 })
    expect(elementFix(72, 'Fire', earth, data)).toBe(108)
    expect(elementFix(73, 'Fire', earth, data)).toBe(109)
  })

  it('turns a small hit into 0 when the percentage is low', () => {
    // Neutral against Ghost level 1 is 25%: 3 × 25 / 100 = 0.75 → 0;  4 × 25 / 100 = 1
    const ghost = monsterFighter({ element: 'Ghost', elementLevel: 1 })
    expect(elementFix(3, 'Neutral', ghost, data)).toBe(0)
    expect(elementFix(4, 'Neutral', ghost, data)).toBe(1)
  })

  it('gives 0 or a negative number where the table does', () => {
    // Neutral against Ghost level 3 is 0%; Poison against Undead level 1 is −25%: 100 × −25 / 100 = −25
    expect(elementFix(100, 'Neutral', monsterFighter({ element: 'Ghost', elementLevel: 3 }), data)).toBe(0)
    expect(elementFix(100, 'Poison', monsterFighter({ element: 'Undead', elementLevel: 1 }), data)).toBe(-25)
  })
})

describe('attackerCardFix, melee', () => {
  const target = monsterFighter({ race: 'Demihuman', element: 'Earth', size: 'Medium', monsterClass: 'Boss' })

  it('adds 20% against a race: the added part is cut to a whole number', () => {
    const attacker = playerFighter({ weapon: SWORD, bonuses: gearWith({ kind: 'physicalDamageVsRace', race: 'Demihuman', percent: 20 }) })
    // rate 1000 × 120 / 100 = 1200;  72 − 72 × (1000 − 1200) / 1000 = 72 + 14.4 → 72 + 14 = 86
    expect(attackerCardFix(72, attacker, target, 'right', MELEE, data)).toBe(86)
    // The bonus is for another race: nothing changes.
    expect(attackerCardFix(72, attacker, monsterFighter({ race: 'Plant' }), 'right', MELEE, data)).toBe(72)
  })

  it('adds bonuses of one kind together, and the entry for "all" to the one for the target', () => {
    const gear = gearWith(
      { kind: 'physicalDamageVsRace', race: 'Demihuman', percent: 20 },
      { kind: 'physicalDamageVsRace', race: 'Demihuman', percent: 20 },
      { kind: 'physicalDamageVsRace', race: 'All', percent: 10 }
    )
    // rate 1000 × 150 / 100 = 1500;  1000 + 1000 × 500 / 1000 = 1500   (not 1.2 × 1.2 × 1.1)
    expect(attackerCardFix(1000, playerFighter({ weapon: SWORD, bonuses: gear }), target, 'right', MELEE, data)).toBe(1500)
  })

  it('multiplies kinds into one rate out of 1000, cutting the fraction off after every factor', () => {
    const gear = gearWith(
      { kind: 'physicalDamageVsElement', element: 'Earth', percent: 15 },
      { kind: 'physicalDamageVsRace', race: 'Demihuman', percent: 15 },
      { kind: 'physicalDamageVsSize', size: 'Medium', percent: 15 },
      { kind: 'physicalDamageVsClass', class: 'Boss', percent: 15 }
    )
    // 1000 → ×115/100 = 1150 → ×115/100 = 1322 (1322.5) → ×115/100 = 1520 (1520.3) → ×115/100 = 1748
    // 10,000 + 10,000 × 748 / 1000 = 17,480   (four exact factors of 1.15 would give 17,490)
    expect(attackerCardFix(10_000, playerFighter({ weapon: SWORD, bonuses: gear }), target, 'right', MELEE, data)).toBe(17_480)
  })

  it('counts a by-element bonus limited to some attacks only for those', () => {
    const rangedOnly = { melee: false, ranged: true, weapon: true, magic: false, misc: false, normalAttacks: true, skills: true }
    const gear = gearWith({ kind: 'physicalDamageVsElement', element: 'Earth', percent: 50, trigger: rangedOnly })
    const attacker = playerFighter({ weapon: SWORD, bonuses: gear })
    expect(attackerCardFix(100, attacker, target, 'right', MELEE, data)).toBe(100)
    expect(attackerCardFix(100, attacker, target, 'right', RANGED, data)).toBe(150)
  })

  it('adds the melee damage percentage for melee and the ranged one for ranged', () => {
    const gear = gearWith({ kind: 'meleeDamagePercent', percent: 10 }, { kind: 'rangedDamagePercent', percent: 30 })
    const attacker = playerFighter({ weapon: SWORD, bonuses: gear })
    expect(attackerCardFix(100, attacker, target, 'right', MELEE, data)).toBe(110)
    expect(attackerCardFix(100, attacker, target, 'right', RANGED, data)).toBe(130)
  })

  it('counts a race group and a bonus against one monster', () => {
    const gear = gearWith(
      { kind: 'damageVsRaceGroup', raceGroup: 'Orc', percent: 30 },
      { kind: 'physicalDamageVsMonster', mobId: ORC_WARRIOR, percent: 10 }
    )
    const attacker = playerFighter({ weapon: SWORD, bonuses: gear })
    // 1000 → ×130/100 = 1300 → ×110/100 = 1430:  100 + 43 = 143
    expect(attackerCardFix(100, attacker, orcWarrior(), 'right', MELEE, data)).toBe(143)
    expect(attackerCardFix(100, attacker, target, 'right', MELEE, data)).toBe(100)
  })

  it('gives the left weapon’s bonuses to the right hand; the left hand keeps only its bonus against one monster', () => {
    const gear = gearWith(
      { kind: 'physicalDamageVsRace', race: 'Demihuman', percent: 20 },
      ['leftWeapon', { kind: 'physicalDamageVsRace', race: 'Demihuman', percent: 20 }],
      ['leftWeapon', { kind: 'physicalDamageVsMonster', mobId: ORC_WARRIOR, percent: 10 }]
    )
    const dual = playerFighter({ weapon: SWORD, leftWeapon: DAGGER, bonuses: gear })
    const orc = orcWarrior()
    // Right: 20 + 20 = 40% → rate 1400.  Left: only the 10% against this monster → rate 1100.
    expect(attackerCardFix(100, dual, orc, 'right', MELEE, data)).toBe(140)
    expect(attackerCardFix(100, dual, orc, 'left', MELEE, data)).toBe(110)
    expect(attackerCardFix(100, dual, target, 'left', MELEE, data)).toBe(100)
  })

  it('leaves 0 damage at 0', () => {
    const attacker = playerFighter({ weapon: SWORD, bonuses: gearWith({ kind: 'physicalDamageVsRace', race: 'All', percent: 100 }) })
    expect(attackerCardFix(0, attacker, target, 'right', MELEE, data)).toBe(0)
  })
})

describe('attackerCardFix, shooting', () => {
  it('adds the ammunition’s bonuses to the gear’s, and nothing from a left-hand weapon', () => {
    const gear = gearWith(
      { kind: 'physicalDamageVsRace', race: 'Brute', percent: 20 },
      ['ammo', { kind: 'physicalDamageVsRace', race: 'Brute', percent: 5 }],
      ['ammo', { kind: 'physicalDamageVsSize', size: 'Large', percent: 10 }],
      ['leftWeapon', { kind: 'physicalDamageVsRace', race: 'Brute', percent: 50 }]
    )
    const archer = playerFighter({ weapon: BOW, bonuses: gear })
    const target = monsterFighter({ race: 'Brute', size: 'Large' })
    // 1000 → ×125/100 = 1250 → ×110/100 = 1375:  200 + 200 × 375 / 1000 = 275
    expect(attackerCardFix(200, archer, target, 'right', RANGED, data)).toBe(275)
    // The same arrows do nothing for a sword.
    expect(attackerCardFix(200, playerFighter({ weapon: SWORD, bonuses: gear }), target, 'right', MELEE, data)).toBe(340)
  })
})

describe('defenderCardFix', () => {
  const orc = orcWarrior()

  it('takes 30% off against a race: the part taken off is cut, so the result is rounded up', () => {
    const target = playerFighter({ bonuses: gearWith({ kind: 'damageReductionFromRace', race: 'Demihuman', percent: 30 }) })
    // rate 700:  99 − 99 × 300 / 1000 = 99 − 29.7 → 99 − 29 = 70
    expect(defenderCardFix(99, orc, target, 'Neutral', MELEE, data)).toBe(70)
  })

  it('never brings a hit to 0 with less than a full reduction', () => {
    const target = playerFighter({ bonuses: gearWith({ kind: 'damageReductionFromRace', race: 'All', percent: 99 }) })
    // 1 − 1 × 990 / 1000 = 1 − 0 = 1
    expect(defenderCardFix(1, orc, target, 'Neutral', MELEE, data)).toBe(1)
    const immune = playerFighter({ bonuses: gearWith({ kind: 'damageReductionFromRace', race: 'All', percent: 100 }) })
    expect(defenderCardFix(50, orc, immune, 'Neutral', MELEE, data)).toBe(0)
    // More than everything counts as everything.
    const beyond = playerFighter({ bonuses: gearWith({ kind: 'damageReductionFromRace', race: 'All', percent: 150 }) })
    expect(defenderCardFix(50, orc, beyond, 'Neutral', MELEE, data)).toBe(0)
  })

  it('multiplies element, size, race group, race, class, monster and range into one rate', () => {
    const gear = gearWith(
      { kind: 'damageReductionFromElement', element: 'Neutral', percent: 20 },
      { kind: 'damageReductionFromSize', size: 'Medium', percent: 15 },
      { kind: 'damageReductionFromRaceGroup', raceGroup: 'Orc', percent: 10 },
      { kind: 'damageReductionFromRace', race: 'Demihuman', percent: 30 },
      { kind: 'damageReductionFromClass', class: 'Normal', percent: 5 },
      { kind: 'damageReductionFromMonster', mobId: ORC_WARRIOR, percent: 10 },
      { kind: 'meleeDamageReduction', percent: 5 },
      { kind: 'rangedDamageReduction', percent: 50 }
    )
    const target = playerFighter({ bonuses: gear })
    // 1000 → ×80 = 800 → ×85 = 680 → ×90 = 612 → ×70 = 428 (428.4) → ×95 = 406 (406.6) → ×90 = 365 (365.4)
    //      → ×95 = 346 (346.75)
    // 1000 − 1000 × (1000 − 346) / 1000 = 346
    expect(defenderCardFix(1000, orc, target, 'Neutral', MELEE, data)).toBe(346)
    // Ranged: the last factor is ×50 instead: 365 × 50 / 100 = 182
    expect(defenderCardFix(1000, orc, target, 'Neutral', RANGED, data)).toBe(182)
  })

  it('counts a reduction limited to some attacks only for those', () => {
    const rangedOnly = { melee: false, ranged: true, weapon: true, magic: false, misc: false, normalAttacks: true, skills: true }
    const gear = gearWith({ kind: 'damageReductionFromRace', race: 'Demihuman', percent: 40, trigger: rangedOnly })
    const target = playerFighter({ bonuses: gear })
    expect(defenderCardFix(100, orc, target, 'Neutral', MELEE, data)).toBe(100)
    expect(defenderCardFix(100, orc, target, 'Neutral', RANGED, data)).toBe(60)
  })

  it('goes by the element of the attack, not of the attacker', () => {
    // The Orc Warrior is an Earth monster, but its normal attack is Neutral.
    const target = playerFighter({ bonuses: gearWith({ kind: 'damageReductionFromElement', element: 'Earth', percent: 50 }) })
    expect(defenderCardFix(100, orc, target, 'Neutral', MELEE, data)).toBe(100)
  })
})
