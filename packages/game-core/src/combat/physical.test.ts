import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import type { BonusSet } from '../equipment/bonus-set.ts'
import { createRng } from '../rng.ts'
import type { Combatant, CombatantWeapon } from '../state/types.ts'
import { monsterCombatant } from './monster.ts'
import { physicalDamage, physicalDamageByHand, resolveNormalAttack } from './physical.ts'
import type { SkillUse } from './skill-use.ts'
import { gearWith, highRolls, lowRolls, monsterFighter, noRolls, playerFighter } from './test-kit.ts'

const data = loadTestData()
/** Wall-clock checks run only in `pnpm bench` (serial, vitest.bench.config.ts); the parallel suite skips them. */
const BENCH = process.env.RO_IDLE_BENCH === '1'
const RED_PLANT = 1078
const BASH = 5

const SWORD: CombatantWeapon = { atk: 100, level: 1, type: '1hSword', element: 'Neutral', refine: 0 }
const DAGGER: CombatantWeapon = { atk: 100, level: 1, type: 'Dagger', element: 'Neutral', refine: 0 }
const NO_CRIT = { critical: false }
const CRIT = { critical: true }

const DEX_50 = { str: 1, agi: 1, vit: 1, int: 1, dex: 50, luk: 1 }

/** The plan's attacker: weapon attack 100, weapon level 1, DEX 50, base attack 60. */
function swordsman(changes: Partial<Combatant> = {}): Combatant {
  return playerFighter({ stats: DEX_50, baseAtk: 60, weapon: SWORD, atkMax: 100, hit: 999, ...changes })
}

/** The plan's target: medium, hard defence 25, VIT 10 (so soft defence is exactly 10: (10/20)² = 0). */
function target(changes: Partial<Combatant> = {}): Combatant {
  return monsterFighter({ def: 25, def2: 10, size: 'Medium', ...changes })
}

/** Lowest and highest possible damage of a hit. */
function range(attacker: Combatant, defender: Combatant, opts = NO_CRIT): [number, number] {
  return [physicalDamage(attacker, defender, opts, lowRolls, data), physicalDamage(attacker, defender, opts, highRolls, data)]
}

function mob(id: number): Combatant {
  const found = data.mob(id)
  if (found === undefined) throw new Error(`no monster ${id} in the test data`)
  return monsterCombatant(found, 'm1')
}

describe('physicalDamage: the order of steps, player attacking monster', () => {
  it('base damage, then defence', () => {
    // min = DEX 50 × (80 + 1 × 20) / 100 = 50; the roll is 50 … 99 (never the full 100)
    // size (sword on medium) 100%;  + base attack 60  →  110 … 159
    // defence: 110 × 75 / 100 = 82 (82.5), − 10 = 72;   159 × 75 / 100 = 119 (119.25), − 10 = 109
    expect(range(swordsman(), target())).toEqual([72, 109])
  })

  it('size modifier applies to the weapon roll only, before base attack', () => {
    // A dagger on a medium target is 75%: 50 × 75 / 100 = 37 (37.5), + 60 = 97;   99 × 75 / 100 = 74, + 60 = 134
    // defence: 97 × 75 / 100 = 72 (72.75), − 10 = 62;   134 × 75 / 100 = 100 (100.5), − 10 = 90
    expect(range(swordsman({ weapon: DAGGER }), target())).toEqual([62, 90])
  })

  it('gear can remove the size penalty', () => {
    const gear = gearWith({ kind: 'ignoreSizePenalty' })
    expect(range(swordsman({ weapon: DAGGER, bonuses: gear }), target())).toEqual([72, 109])
  })

  it('the element table comes after defence', () => {
    // Fire on Earth level 1 is 150%:  72 × 150 / 100 = 108;   109 × 150 / 100 = 163 (163.5)
    // (before defence it would be 110 × 1.5 = 165 → 123 − 10 = 113)
    const fireSword = swordsman({ weapon: { ...SWORD, element: 'Fire' } })
    expect(range(fireSword, target({ element: 'Earth' }))).toEqual([108, 163])
  })

  it('a 20% race card comes after defence', () => {
    // 72 + 72 × 200 / 1000 = 72 + 14 = 86;   109 + 109 × 200 / 1000 = 109 + 21 = 130
    const gear = gearWith({ kind: 'physicalDamageVsRace', race: 'Demihuman', percent: 20 })
    expect(range(swordsman({ bonuses: gear }), target({ race: 'Demihuman' }))).toEqual([86, 130])
  })

  it('size, defence, element, card — all together, in that order', () => {
    // low:  37 + 60 = 97 → 72 − 10 = 62 → × 150 / 100 = 93 → + 93 × 200 / 1000 (18) = 111
    // high: 74 + 60 = 134 → 100 − 10 = 90 → × 150 / 100 = 135 → + 135 × 200 / 1000 (27) = 162
    const gear = gearWith({ kind: 'physicalDamageVsRace', race: 'Demihuman', percent: 20 })
    const attacker = swordsman({ weapon: { ...DAGGER, element: 'Fire' }, bonuses: gear })
    expect(range(attacker, target({ element: 'Earth', race: 'Demihuman' }))).toEqual([111, 162])
  })

  it('refine attack is added after defence, over-refine damage before it', () => {
    const refined: BonusSet = {
      untranslated: [],
      refine: { weaponAtk: 14, weaponOverRefine: 0, leftWeaponAtk: 0, leftWeaponOverRefine: 0, armorDef: 0 }
    }
    // 72 + 14 = 86;  109 + 14 = 123   (before defence: 124 × 75 / 100 − 10 = 83)
    expect(range(swordsman({ bonuses: refined }), target())).toEqual([86, 123])

    const overRefined: BonusSet = {
      untranslated: [],
      refine: { weaponAtk: 0, weaponOverRefine: 20, leftWeaponAtk: 0, leftWeaponOverRefine: 0, armorDef: 0 }
    }
    // + 1 … 20 on top of base attack:  111 × 75 / 100 = 83 (83.25), − 10 = 73;   179 × 75 / 100 = 134 (134.25), − 10 = 124
    expect(range(swordsman({ bonuses: overRefined }), target())).toEqual([73, 124])
  })

  it('refine attack is multiplied by the element table and by cards', () => {
    const gear = gearWith({ kind: 'physicalDamageVsRace', race: 'All', percent: 20 })
    gear.refine = { weaponAtk: 14, weaponOverRefine: 0, leftWeaponAtk: 0, leftWeaponOverRefine: 0, armorDef: 0 }
    // (72 + 14) × 150 / 100 = 129 → + 129 × 200 / 1000 (25) = 154
    const attacker = swordsman({ weapon: { ...SWORD, element: 'Fire' }, bonuses: gear })
    expect(physicalDamage(attacker, target({ element: 'Earth' }), NO_CRIT, lowRolls, data)).toBe(154)
  })

  it('weapon level raises the low end of the roll', () => {
    // level 4: 50 × (80 + 80) / 100 = 80 … 99.  80 + 60 = 140 → 105 − 10 = 95;  the high end stays 109
    expect(range(swordsman({ weapon: { ...SWORD, level: 4 } }), target())).toEqual([95, 109])
  })

  it('a weapon weaker than DEX always rolls its full attack', () => {
    // attack 30: min = 50, capped at 30; no roll.  30 + 60 = 90 → 67 (67.5) − 10 = 57
    expect(range(swordsman({ weapon: { ...SWORD, atk: 30 } }), target())).toEqual([57, 57])
  })

  it('takes nothing from the inputs and changes neither fighter', () => {
    const attacker = swordsman({ bonuses: gearWith({ kind: 'physicalDamageVsRace', race: 'All', percent: 20 }) })
    const defender = target()
    const before = JSON.stringify([attacker, defender])
    physicalDamage(attacker, defender, NO_CRIT, createRng(1), data)
    expect(JSON.stringify([attacker, defender])).toBe(before)
  })
})

describe('physicalDamage: edges', () => {
  it('bare hands: no weapon roll, only base attack', () => {
    // weapon attack 0: min = DEX 50 capped at 0.  0 + 60 = 60 → 45 − 10 = 35
    const fists = playerFighter({ stats: DEX_50, baseAtk: 60 })
    expect(range(fists, target())).toEqual([35, 35])
  })

  it('defence 0: only the soft part comes off', () => {
    // 110 − 10 = 100;  159 − 10 = 149
    expect(range(swordsman(), target({ def: 0 }))).toEqual([100, 149])
  })

  it('defence 99 and more: the hit is floored at 1 after defence', () => {
    // 110 × 1 / 100 = 1, − 10 = −9 → 1;   159 × 1 / 100 = 1 → 1
    expect(range(swordsman(), target({ def: 99 }))).toEqual([1, 1])
    // 100 or above takes everything: 0 − 10 → 1
    expect(range(swordsman(), target({ def: 120 }))).toEqual([1, 1])
  })

  it('refine attack counts against a negative number before the floor of 1', () => {
    const refined: BonusSet = {
      untranslated: [],
      refine: { weaponAtk: 14, weaponOverRefine: 0, leftWeaponAtk: 0, leftWeaponOverRefine: 0, armorDef: 0 }
    }
    // −9 + 14 = 5
    expect(physicalDamage(swordsman({ bonuses: refined }), target({ def: 99 }), NO_CRIT, lowRolls, data)).toBe(5)
  })

  it('negative hard defence adds damage', () => {
    // 110 × 120 / 100 = 132, − 10 = 122
    expect(physicalDamage(swordsman(), target({ def: -20 }), NO_CRIT, lowRolls, data)).toBe(122)
  })

  it('a hit of 1 stays 1 at 100% or more of the element table', () => {
    // 1 × 150 / 100 = 1 (1.5)
    const fireSword = swordsman({ weapon: { ...SWORD, element: 'Fire' } })
    expect(physicalDamage(fireSword, target({ def: 99, element: 'Earth' }), NO_CRIT, lowRolls, data)).toBe(1)
  })

  it('the element table can bring a hit to 0: a low percentage on a small hit, or 0%', () => {
    // Neutral on Ghost level 1 is 25%:  1 × 25 / 100 = 0;   72 × 25 / 100 = 18
    expect(physicalDamage(swordsman(), target({ def: 99, element: 'Ghost' }), NO_CRIT, lowRolls, data)).toBe(0)
    expect(physicalDamage(swordsman(), target({ element: 'Ghost' }), NO_CRIT, lowRolls, data)).toBe(18)
    // Neutral on Ghost level 3 is 0%
    expect(range(swordsman(), target({ element: 'Ghost', elementLevel: 3 }))).toEqual([0, 0])
  })

  it('a negative element percentage gives 0, never a heal, and cards cannot bring it back', () => {
    // Poison on Undead level 1 is −25%:  72 × −25 / 100 = −18 → 0
    const gear = gearWith({ kind: 'physicalDamageVsRace', race: 'All', percent: 100 })
    const poisonSword = swordsman({ weapon: { ...SWORD, element: 'Poison' }, bonuses: gear })
    expect(range(poisonSword, target({ element: 'Undead' }))).toEqual([0, 0])
  })

  it('a plant-type monster takes 1, whatever the attacker has', () => {
    const plant = mob(RED_PLANT)
    expect(physicalDamageByHand(swordsman(), plant, NO_CRIT, noRolls, data)).toEqual({ right: 1, left: 0 })
    expect(physicalDamageByHand(swordsman(), plant, { critical: true, hits: 2 }, noRolls, data)).toEqual({ right: 2, left: 0 })
    // Two weapons: 1 each, and never more than 2 together.
    const dual = swordsman({ leftWeapon: DAGGER })
    expect(physicalDamageByHand(dual, plant, NO_CRIT, noRolls, data)).toEqual({ right: 1, left: 1 })
    expect(physicalDamageByHand(dual, plant, { critical: false, hits: 2 }, noRolls, data)).toEqual({ right: 1, left: 1 })
  })
})

describe('physicalDamage: critical', () => {
  it('does the full weapon attack and ignores both defences; there is no damage multiplier', () => {
    // 100 + 60 = 160, whatever is rolled and whatever the defence
    expect(range(swordsman(), target(), CRIT)).toEqual([160, 160])
    expect(range(swordsman(), target({ def: 99, def2: 99 }), CRIT)).toEqual([160, 160])
  })

  it('still goes through size, element and cards', () => {
    // 100 × 75 / 100 = 75, + 60 = 135 → × 150 / 100 = 202 (202.5) → + 202 × 200 / 1000 (40) = 242
    const gear = gearWith({ kind: 'physicalDamageVsRace', race: 'All', percent: 20 })
    const attacker = swordsman({ weapon: { ...DAGGER, element: 'Fire' }, bonuses: gear })
    expect(range(attacker, target({ element: 'Earth' }), CRIT)).toEqual([242, 242])
  })

  it('adds gear’s critical damage percentage to the base damage', () => {
    // 160 + 160 × 40 / 100 = 224;  nothing is added to a hit that is not critical
    const gear = gearWith({ kind: 'critDamagePercent', percent: 40 })
    expect(range(swordsman({ bonuses: gear }), target(), CRIT)).toEqual([224, 224])
    expect(range(swordsman({ bonuses: gear }), target())).toEqual([72, 109])
  })

  it('does not pierce: defence-ratio gear only works on hits that are not critical', () => {
    const icePick = gearWith({ kind: 'defRatioDamageVsRace', race: 'All' })
    // not critical: 110 × (25 + 10) / 100 = 38 (38.5), nothing subtracted
    expect(physicalDamage(swordsman({ bonuses: icePick }), target(), NO_CRIT, lowRolls, data)).toBe(38)
    expect(physicalDamage(swordsman({ bonuses: icePick }), target(), CRIT, lowRolls, data)).toBe(160)
  })
})

describe('physicalDamage: bow with arrows', () => {
  const DEX_80 = { ...DEX_50, dex: 80 }
  const bow: CombatantWeapon = { atk: 50, level: 1, type: 'Bow', element: 'Neutral', refine: 0 }
  const archer = (changes: Partial<Combatant> = {}) =>
    playerFighter({ stats: DEX_80, baseAtk: 90, weapon: bow, arrowAtk: 25, attackRangeCells: 5, ...changes })

  it('rolls the weapon between min × max / 100 and max, then the arrow from 0 to its attack − 1', () => {
    // min = DEX 80 × 100 / 100 = 80, capped at 50, then × 50 / 100 = 25;  roll 25 … 49
    // arrow: 0 … 24.   low: 25 + 0 + 90 = 115 → 86 (86.25) − 10 = 76;   high: 49 + 24 + 90 = 163 → 122 (122.25) − 10 = 112
    expect(range(archer(), target())).toEqual([76, 112])
  })

  it('a critical adds the full weapon and the full arrow', () => {
    // 50 + 25 + 90 = 165
    expect(range(archer(), target(), CRIT)).toEqual([165, 165])
  })

  it('raises the top of the roll when min × max / 100 is above the weapon attack', () => {
    // attack 150, level 3, DEX 99:  min = 99 × 140 / 100 = 138, × 150 / 100 = 207 > 150, so every roll is 207
    // low: 207 + 0 + 90 = 297 → 222 (222.75) − 10 = 212;   high: 207 + 24 + 90 = 321 → 240 (240.75) − 10 = 230
    const strong = archer({ stats: { ...DEX_80, dex: 99 }, weapon: { ...bow, atk: 150, level: 3 } })
    expect(range(strong, target())).toEqual([212, 230])
    // critical: 207 + 25 + 90 = 322
    expect(range(strong, target(), CRIT)).toEqual([322, 322])
  })

  it('without arrows nothing is added', () => {
    // low: 25 + 90 = 115 → 76;   high: 49 + 90 = 139 → 104 (104.25) − 10 = 94
    expect(range(archer({ arrowAtk: 0 }), target())).toEqual([76, 94])
  })

  it('arrows do nothing for a weapon that does not shoot', () => {
    expect(range(swordsman({ arrowAtk: 25 }), target())).toEqual([72, 109])
  })

  it('takes the arrow’s element (already the weapon’s element on the fighter) and the arrow’s card-like bonuses', () => {
    const gear = gearWith(['ammo', { kind: 'physicalDamageVsRace', race: 'Formless', percent: 10 }])
    const fireArcher = archer({ weapon: { ...bow, element: 'Fire' }, bonuses: gear })
    // 76 × 150 / 100 = 114 → + 114 × 100 / 1000 (11) = 125
    expect(physicalDamage(fireArcher, target({ element: 'Earth', race: 'Formless' }), NO_CRIT, lowRolls, data)).toBe(125)
  })

  it('a gun’s critical is worked out like a melee one: full weapon attack, no arrow', () => {
    const gunner = archer({ weapon: { ...bow, type: 'Revolver' } })
    // 50 + 90 = 140
    expect(range(gunner, target(), CRIT)).toEqual([140, 140])
    // not critical it shoots like a bow
    expect(range(gunner, target())).toEqual([76, 112])
  })
})

describe('physicalDamage: two weapons and katar', () => {
  const left: CombatantWeapon = { atk: 60, level: 1, type: 'Dagger', element: 'Neutral', refine: 0 }

  it('dual wield: the right hand does 50%, the left 30%, each worked out on its own', () => {
    // right: 72 → × 50 / 100 = 36;   109 → 54 (54.5)
    // left: min = 50, roll 50 … 59; dagger on medium 75%: 37 (37.5) + 60 = 97 → 72 − 10 = 62 → × 30 / 100 = 18 (18.6)
    //       59 × 75 / 100 = 44 (44.25) + 60 = 104 → 78 − 10 = 68 → × 30 / 100 = 20 (20.4)
    const dual = swordsman({ leftWeapon: left })
    expect(physicalDamageByHand(dual, target(), NO_CRIT, lowRolls, data)).toEqual({ right: 36, left: 18 })
    expect(physicalDamageByHand(dual, target(), NO_CRIT, highRolls, data)).toEqual({ right: 54, left: 20 })
  })

  it('dual wield: the right hand does at least 1; the left is floored at 0 after defence and then stays 0', () => {
    // right: −9 → 1 → × 50 / 100 = 0 → 1.   left: 97 × 1 / 100 = 0, − 10 = −10 → 0
    expect(physicalDamageByHand(swordsman({ leftWeapon: left }), target({ def: 99 }), NO_CRIT, lowRolls, data)).toEqual({ right: 1, left: 0 })
  })

  it('dual wield: a left hand that did anything does at least 1', () => {
    // left: 97 × 12 / 100 = 11 (11.64), − 10 = 1 → × 30 / 100 = 0 → 1
    const hands = physicalDamageByHand(swordsman({ leftWeapon: left }), target({ def: 88 }), NO_CRIT, lowRolls, data)
    expect(hands.left).toBe(1)
  })

  it('dual wield: each hand uses its own element; the left hand gets no race cards', () => {
    const gear = gearWith(
      { kind: 'physicalDamageVsRace', race: 'All', percent: 20 },
      ['leftWeapon', { kind: 'physicalDamageVsRace', race: 'All', percent: 20 }]
    )
    const dual = swordsman({ leftWeapon: { ...left, element: 'Fire' }, bonuses: gear })
    // right: Neutral 100%: 72 → + 72 × 400 / 1000 (28) = 100 → 50
    // left: Fire on Earth 150%: 62 × 150 / 100 = 93 → no cards → × 30 / 100 = 27 (27.9)
    expect(physicalDamageByHand(dual, target({ element: 'Earth' }), NO_CRIT, lowRolls, data)).toEqual({ right: 50, left: 27 })
  })

  it('dual wield: refine attack of each weapon goes to its own hand', () => {
    const refined: BonusSet = {
      untranslated: [],
      refine: { weaponAtk: 14, weaponOverRefine: 0, leftWeaponAtk: 8, leftWeaponOverRefine: 0, armorDef: 0 }
    }
    // right: (72 + 14) × 50 / 100 = 43;   left: (62 + 8) × 30 / 100 = 21
    expect(physicalDamageByHand(swordsman({ leftWeapon: left, bonuses: refined }), target(), NO_CRIT, lowRolls, data)).toEqual({ right: 43, left: 21 })
  })

  it('a weapon in the left hand only: the bare right hand is not halved, the left does 30%', () => {
    // right (fist): 0 + 60 = 60 → 45 − 10 = 35.   left: 62 → 18
    const leftOnly = playerFighter({ stats: DEX_50, baseAtk: 60, leftWeapon: left })
    expect(physicalDamageByHand(leftOnly, target(), NO_CRIT, lowRolls, data)).toEqual({ right: 35, left: 18 })
  })

  it('katar: the off-hand does 1% of the main hit', () => {
    const katar = swordsman({ weapon: { ...SWORD, atk: 200, type: 'Katar' } })
    // critical: 200 + 60 = 260;  260 × 1 / 100 = 2
    expect(physicalDamageByHand(katar, target(), CRIT, lowRolls, data)).toEqual({ right: 260, left: 2 })
    // low roll: 50 + 60 = 110 → 72;  72 × 1 / 100 = 0
    expect(physicalDamageByHand(katar, target(), NO_CRIT, lowRolls, data)).toEqual({ right: 72, left: 0 })
  })

  it('a double attack doubles the right hand only', () => {
    expect(physicalDamageByHand(swordsman(), target(), { critical: false, hits: 2 }, lowRolls, data)).toEqual({ right: 144, left: 0 })
    // dual: 72 × 2 = 144 → × 50 / 100 = 72;  the left hand stays 18
    const dual = swordsman({ leftWeapon: left })
    expect(physicalDamageByHand(dual, target(), { critical: false, hits: 2 }, lowRolls, data)).toEqual({ right: 72, left: 18 })
  })
})

describe('physicalDamage: monster attacking player', () => {
  const anubisLike = () => monsterFighter({ atkMin: 530, atkMax: 1697, race: 'Demihuman', size: 'Large', hit: 999 })
  const knight = (changes: Partial<Combatant> = {}) => playerFighter({ def: 40, def2: 50, ...changes })

  it('rolls from attack up to but not including attack 2, then the player’s defence', () => {
    // soft: 50×3/10 = 15;  50²/150 = 16;  16 − 15 − 1 = 0;  50/2 = 25  →  40
    // 530 × 60 / 100 = 318 − 40 = 278;   1696 × 60 / 100 = 1017 (1017.6) − 40 = 977
    expect(range(anubisLike(), knight())).toEqual([278, 977])
  })

  it('a monster’s normal attack skips the element table', () => {
    // Ghost armour would take a Neutral hit down to 25%; a monster's normal attack is not looked up at all.
    expect(range(anubisLike(), knight({ element: 'Ghost' }))).toEqual([278, 977])
  })

  it('the player’s reductions apply last', () => {
    const gear = gearWith(
      { kind: 'damageReductionFromRace', race: 'Demihuman', percent: 30 },
      { kind: 'damageReductionFromElement', element: 'Neutral', percent: 20 }
    )
    // rate: 1000 × 80 / 100 = 800 → × 70 / 100 = 560.   278 − 278 × 440 / 1000 (122.32 → 122) = 156
    expect(physicalDamage(anubisLike(), knight({ bonuses: gear }), NO_CRIT, lowRolls, data)).toBe(156)
  })

  it('melee and ranged reductions go by the monster’s reach', () => {
    const gear = gearWith({ kind: 'meleeDamageReduction', percent: 10 }, { kind: 'rangedDamageReduction', percent: 50 })
    // 278 − 278 × 100 / 1000 (27) = 251;   reach 9: 278 − 139 = 139
    expect(physicalDamage(anubisLike(), knight({ bonuses: gear }), NO_CRIT, lowRolls, data)).toBe(251)
    const archer = { ...anubisLike(), attackRangeCells: 9 }
    expect(physicalDamage(archer, knight({ bonuses: gear }), NO_CRIT, lowRolls, data)).toBe(139)
  })

  it('more attackers weaken both defences of the player', () => {
    // 4 attackers: hard 40 × 90 / 100 = 36; VIT 45: 13 + max(0, 13 − 13 − 1) + 22 = 35
    // 530 × 64 / 100 = 339 (339.2) − 35 = 304
    expect(physicalDamage(anubisLike(), knight({ attackersCount: 4 }), NO_CRIT, lowRolls, data)).toBe(304)
  })

  it('is at least 1 against any defence', () => {
    const poring = monsterFighter({ atkMin: 7, atkMax: 10 })
    expect(range(poring, knight({ def: 99, def2: 99 }))).toEqual([1, 1])
  })

  it('gear that blocks a percentage of weapon damage takes it off at the very end', () => {
    const gear = gearWith({ kind: 'physicalImmunityPercent', percent: 20 })
    // 278 − 278 × 20 / 100 (55.6 → 55) = 223
    expect(physicalDamage(anubisLike(), knight({ bonuses: gear }), NO_CRIT, lowRolls, data)).toBe(223)
    const all = gearWith({ kind: 'physicalImmunityPercent', percent: 100 })
    expect(physicalDamage(anubisLike(), knight({ bonuses: all }), NO_CRIT, lowRolls, data)).toBe(0)
  })
})

describe('physicalDamage: skill slot', () => {
  const bash = (changes: Partial<SkillUse> = {}): SkillUse => ({ skillId: BASH, level: 10, ratioPercent: 400, hits: 1, element: 'Neutral', ...changes })

  it('reads the skill range through the level getter, so a level above 13 is still ranged (skill_get_range, review M9)', () => {
    const strafe = (level: number): SkillUse => ({ skillId: 46, level, ratioPercent: 100, hits: 1, element: 'Neutral' })
    const guarded = playerFighter({ bonuses: gearWith({ kind: 'rangedDamageReduction', percent: 50 }) })
    const plain = physicalDamage(swordsman(), playerFighter(), { critical: false, skill: strafe(1) }, lowRolls, data)
    const far = physicalDamage(swordsman(), guarded, { critical: false, skill: strafe(1) }, lowRolls, data)
    expect(far).toBeLessThan(plain)
    expect(physicalDamage(swordsman(), guarded, { critical: false, skill: strafe(20) }, lowRolls, data)).toBe(far)
  })

  it('applies the ratio to the base damage, before defence', () => {
    // 110 × 400 / 100 = 440 → 330 − 10 = 320
    expect(physicalDamage(swordsman(), target(), { critical: false, skill: bash() }, lowRolls, data)).toBe(320)
  })

  it('uses the skill’s element and its number of hits', () => {
    // 320 × 150 / 100 = 480, × 2 hits = 960
    const skill = bash({ element: 'Fire', hits: 2 })
    expect(physicalDamage(swordsman(), target({ element: 'Earth' }), { critical: false, skill }, lowRolls, data)).toBe(960)
    // −3: one hit shown as three: 320 / 3 = 106, × 3 = 318
    expect(physicalDamage(swordsman(), target(), { critical: false, skill: bash({ hits: -3 }) }, lowRolls, data)).toBe(318)
  })

  it('adds gear’s bonus for that skill right after the ratio', () => {
    const gear = gearWith({ kind: 'skillDamagePercent', skillId: BASH, percent: 10 })
    // 440 + 44 = 484 → 363 − 10 = 353
    expect(physicalDamage(swordsman({ bonuses: gear }), target(), { critical: false, skill: bash() }, lowRolls, data)).toBe(353)
  })

  it('uses the right hand only', () => {
    const dual = swordsman({ leftWeapon: DAGGER })
    expect(physicalDamageByHand(dual, target(), { critical: false, skill: bash() }, lowRolls, data)).toEqual({ right: 320, left: 0 })
  })
})

describe('resolveNormalAttack', () => {
  it('reports a hit with its damage', () => {
    expect(resolveNormalAttack(swordsman(), target(), lowRolls, data)).toEqual({ outcome: 'hit', damage: 72, hits: 1, leftHandDamage: 0 })
  })

  it('checks perfect dodge before anything else, even before a certain critical', () => {
    const lucky = playerFighter({ perfectDodge: 1 })
    const attacker = monsterFighter({ kind: 'mercenary', atkMin: 10, atkMax: 20, critical: 5000, hit: 999 })
    expect(resolveNormalAttack(attacker, lucky, lowRolls, data)).toEqual({ outcome: 'perfectDodge', damage: 0, hits: 1, leftHandDamage: 0 })
  })

  it('misses against Flee it cannot reach', () => {
    const clumsy = swordsman({ hit: 1 })
    expect(resolveNormalAttack(clumsy, target({ flee: 500 }), highRolls, data)).toEqual({ outcome: 'miss', damage: 0, hits: 1, leftHandDamage: 0 })
  })

  it('a critical never misses and does the maximum weapon damage', () => {
    const sharp = swordsman({ hit: 1, critical: 2000 })
    const dodgy = target({ flee: 500 })
    const rng = createRng(5)
    for (let i = 0; i < 1000; i++) {
      expect(resolveNormalAttack(sharp, dodgy, rng, data)).toEqual({ outcome: 'critical', damage: 160, hits: 1, leftHandDamage: 0 })
    }
  })

  it('a monster never crits', () => {
    const monster = monsterFighter({ atkMin: 10, atkMax: 20, hit: 999 })
    const rng = createRng(11)
    for (let i = 0; i < 1000; i++) expect(resolveNormalAttack(monster, playerFighter(), rng, data).outcome).toBe('hit')
  })

  it('reports a hit that does nothing as a miss', () => {
    const ghost = target({ element: 'Ghost', elementLevel: 3 })
    expect(resolveNormalAttack(swordsman(), ghost, lowRolls, data)).toEqual({ outcome: 'miss', damage: 0, hits: 1, leftHandDamage: 0 })
  })

  it('gear’s double attack makes two hits, but not bare-handed', () => {
    const gear = gearWith({ kind: 'doubleAttackPercent', percent: 100 })
    expect(resolveNormalAttack(swordsman({ bonuses: gear }), target(), lowRolls, data)).toEqual({ outcome: 'hit', damage: 144, hits: 2, leftHandDamage: 0 })
    const fists = playerFighter({ stats: DEX_50, baseAtk: 60, hit: 999, bonuses: gear })
    expect(resolveNormalAttack(fists, target(), lowRolls, data)).toEqual({ outcome: 'hit', damage: 35, hits: 1, leftHandDamage: 0 })
  })

  it('reports the left hand of a dual wielder', () => {
    const dual = swordsman({ leftWeapon: { atk: 60, level: 1, type: 'Dagger', element: 'Neutral', refine: 0 } })
    expect(resolveNormalAttack(dual, target(), lowRolls, data)).toEqual({ outcome: 'hit', damage: 36, hits: 1, leftHandDamage: 18 })
  })

  it('gives the same results for the same seed', () => {
    const attacker = swordsman({ hit: 100, critical: 150 })
    const defender = target({ flee: 110 })
    const run = (seed: number) => {
      const rng = createRng(seed)
      return Array.from({ length: 200 }, () => resolveNormalAttack(attacker, defender, rng, data))
    }
    expect(run(42)).toEqual(run(42))
    expect(run(42)).not.toEqual(run(43))
  })

  it('stays inside the worked-out range over 100,000 seeded attacks, quickly', () => {
    const attacker = swordsman({ hit: 150, critical: 100 })
    const defender = target({ flee: 140 })
    const rng = createRng(2026)
    const seen = { hit: 0, critical: 0, miss: 0, perfectDodge: 0 }
    let outOfRange = 0
    const started = performance.now()
    for (let i = 0; i < 100_000; i++) {
      const result = resolveNormalAttack(attacker, defender, rng, data)
      seen[result.outcome]++
      if (result.outcome === 'hit' && (result.damage < 72 || result.damage > 109)) outOfRange++
      if (result.outcome === 'critical' && result.damage !== 160) outOfRange++
    }
    if (BENCH) expect(performance.now() - started).toBeLessThan(1000)
    expect(outOfRange).toBe(0)
    // critical: (100 − 2 × 1) / 1000 = 9.8%.  hit: 90.2% × (80 + 150 − 140 = 90%) = 81.18%.  miss: 9.02%
    expect(seen.critical / 1000).toBeGreaterThan(9.3)
    expect(seen.critical / 1000).toBeLessThan(10.3)
    expect(seen.hit / 1000).toBeGreaterThan(80.6)
    expect(seen.hit / 1000).toBeLessThan(81.8)
    expect(seen.perfectDodge).toBe(0)
  })
})
