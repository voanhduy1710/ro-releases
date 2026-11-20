import type { Stats } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import type { GameData } from '../data/game-data.ts'
import { loadTestData } from '../data/test-data.ts'
import { dressed } from '../equipment/test-kit.ts'
import type { Gear } from '../equipment/test-kit.ts'
import type { Character } from '../state/types.ts'
import { computeDerived } from './derived.ts'

const data = loadTestData()

const item = (aegisName: string): number => {
  const found = data.itemByName(aegisName)
  if (found === undefined) throw new Error(`no item ${aegisName} in the test data`)
  return found.id
}

const ONES: Stats = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 }

/**
 * Derived stats of a character. Novice at job level 1 has no job bonuses, so its stats are exactly the ones given.
 */
function derive(job: string, stats: Partial<Stats> = {}, gear: Gear = {}, changes: Partial<Character> = {}, from = data) {
  const { character, state } = dressed(job, gear, { stats: { ...ONES, ...stats }, ...changes })
  return computeDerived(character, state, from)
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const inner of Object.values(value)) deepFreeze(inner)
  }
  return value
}

describe('computeDerived: values from stats', () => {
  it('works out the plan values from explicit stat totals', () => {
    const d = derive('Novice', { str: 99, agi: 80, vit: 50, int: 99, dex: 50, luk: 1 }, {}, { baseLevel: 99 })
    expect(d.stats).toEqual({ str: 99, agi: 80, vit: 50, int: 99, dex: 50, luk: 1 })
    // 99 + (99/10)^2 + 50/5 + 1/5 = 99 + 81 + 10 + 0.
    expect(d.baseAtk).toBe(190)
    // 99 + (99/7)^2 = 99 + 14^2; 99 + (99/5)^2 = 99 + 19^2.
    expect([d.matkMin, d.matkMax]).toEqual([295, 460])
    expect(d.hit).toBe(149) // 99 + 50
    expect(d.flee).toBe(179) // 99 + 80
    expect(d.def2).toBe(50)
    expect(d.mdef2).toBe(124) // 99 + 50/2
  })

  it('stores critical and perfect dodge times 10', () => {
    const d = derive('Novice', { luk: 30 })
    expect(d.critical).toBe(110) // 10 + 30 x 10 / 3
    expect(d.perfectDodge).toBe(40) // 30 + 10
  })

  it('soft magic defence is INT + VIT / 2', () => {
    expect(derive('Novice', { int: 60, vit: 40 }).mdef2).toBe(80)
  })

  it('level 1, every stat 1', () => {
    const d = derive('Novice')
    expect(d).toMatchObject({
      maxHp: 40, // 40 x 1.01 = 40.4
      maxSp: 11, // 11 x 1.01 = 11.11
      baseAtk: 1, // 1 + 0 + 0 + 0
      matkMin: 1,
      matkMax: 1,
      hit: 2,
      flee: 2,
      critical: 13, // 10 + 10 / 3
      perfectDodge: 11,
      def: 0,
      def2: 1,
      mdef: 0,
      mdef2: 1,
      attackMotionMs: 498, // 500 - 500 x 5 / 1000 (2.5 -> 2)
      attackDelayMs: 996,
      aspd: 150, // (2000 - 498) / 10 = 150.2
      weightLimit: 20300,
      weightCarried: 0
    })
  })

  it('level 99, every stat 99', () => {
    const all = { str: 99, agi: 99, vit: 99, int: 99, dex: 99, luk: 99 }
    const d = derive('Novice', all, {}, { baseLevel: 99 })
    expect(d).toMatchObject({
      maxHp: 1054, // 530 x 1.99 = 1054.7
      maxSp: 216, // 109 x 1.99 = 216.91
      baseAtk: 218, // 99 + 81 + 19 + 19
      hit: 198,
      flee: 198,
      critical: 340, // 10 + 990 / 3
      perfectDodge: 109,
      def2: 99,
      mdef2: 148, // 99 + 49
      attackMotionMs: 253, // 500 - 500 x 495 / 1000 (247.5 -> 247)
      attackDelayMs: 506,
      aspd: 174, // (2000 - 253) / 10 = 174.7
      weightLimit: 49700 // 20000 + 99 x 300
    })
  })

  it('adds the job bonuses up to the job level', () => {
    // Swordman: STR at job levels 2 and 14, VIT at 6, DEX at 10.
    expect(derive('Swordman', {}, {}, { jobLevel: 13 }).stats).toEqual({ ...ONES, str: 2, vit: 2, dex: 2 })
    expect(derive('Swordman', {}, {}, { jobLevel: 14 }).stats).toEqual({ ...ONES, str: 3, vit: 2, dex: 2 })
  })

  it('is a medium Demihuman of Neutral 1 unless the armour says otherwise', () => {
    expect(derive('Novice')).toMatchObject({ race: 'Demihuman', size: 'Medium', defenseElement: 'Neutral', defenseElementLevel: 1 })
    const ghost = derive('Novice', {}, { armor: { item: item('Cotton_Shirt'), cards: [item('Ghostring_Card')] } })
    expect(ghost).toMatchObject({ defenseElement: 'Ghost', defenseElementLevel: 1 })
  })
})

describe('computeDerived: gear', () => {
  it('adds stats and flat bonuses from gear and cards', () => {
    // Ring: STR +2. Kobold Card: STR +1, critical +4%.
    const ring = derive('Novice', {}, { accessoryLeft: { item: item('Ring'), cards: [item('Kobold_Card')] } })
    expect(ring.stats.str).toBe(4)
    expect(ring.critical).toBe(53) // 4 x 10 + 10 + 10 / 3
    // Mummy Card: hit +20. Andre Card: base attack +20.
    const sword = derive('Novice', {}, { rightHand: { item: item('Sword'), cards: [item('Mummy_Card'), item('Andre_Card')] } })
    expect(sword.hit).toBe(22) // 20 + 1 + 1
    expect(sword.baseAtk).toBe(21) // 20 + 1
    // Whisper Card: flee +20. Yoyo Card: perfect dodge +5, AGI +1.
    const dodge = derive('Novice', {}, { garment: { item: item('Manteau'), cards: [item('Whisper_Card'), item('Yoyo_Card')] } })
    expect(dodge.flee).toBe(23) // 20 + 1 + 2
    expect(dodge.perfectDodge).toBe(61) // 5 x 10 + 1 + 10
  })

  it('applies the magic attack percentage after the stat formula', () => {
    // Rod: magic attack +15%. 295 x 115 / 100 = 339.25; 460 x 115 / 100 = 529.
    const d = derive('Novice', { int: 99 }, { rightHand: { item: item('Rod') } })
    expect([d.matkMin, d.matkMax]).toEqual([339, 529])
  })

  it('reports partly translated items', () => {
    const shelter = item('Shelter_Resistance')
    expect(data.item(shelter)?.fullyTranslated).toBe(false)
    const d = derive('Knight', {}, { leftHand: { item: shelter } })
    expect(d.untranslated).toEqual([shelter])
    expect(d.bonuses.untranslated).toEqual([shelter])
  })
})

describe('computeDerived: defence', () => {
  const chainMail = item('Chain_Mail')
  const helm = item('Helm')

  it('adds the defence of every worn piece', () => {
    expect(derive('Novice').def).toBe(0)
    // Chain Mail 8 + Helm 6.
    expect(derive('Novice', {}, { armor: { item: chainMail }, headTop: { item: helm } }).def).toBe(14)
  })

  it('adds refine defence of all pieces together, rounded once', () => {
    // +7 armour is 490 hundredths: (490 + 50) / 100 = 5.4 -> 5. 8 + 5.
    expect(derive('Novice', {}, { armor: { item: chainMail, refine: 7 } }).def).toBe(13)
    // Two +7 pieces: (980 + 50) / 100 = 10.3 -> 10 (not 5 + 5 by chance; +1 and +1 would be (140 + 50) / 100 = 1).
    expect(derive('Novice', {}, { armor: { item: chainMail, refine: 7 }, headTop: { item: helm, refine: 7 } }).def).toBe(24)
    expect(derive('Novice', {}, { armor: { item: chainMail, refine: 1 }, headTop: { item: helm, refine: 1 } }).def).toBe(15)
  })

  it('reads magic defence from bonuses', () => {
    // Mirror Shield: defence 4, MDEF +5. Silk Robe: defence 3, MDEF +10.
    const d = derive('Novice', {}, { leftHand: { item: item('Mirror_Shield') }, armor: { item: item('Silk_Robe') } })
    expect([d.def, d.mdef]).toEqual([7, 15])
  })

  it('applies percentage bonuses to hard and soft defence', () => {
    // Masamune: defence -67%, soft defence -67%, STR -5, flee +30.
    const d = derive('Novice', { vit: 50 }, { rightHand: { item: item('Masamune') }, armor: { item: chainMail } })
    expect(d.def).toBe(2) // 8 x 33 / 100 = 2.64
    expect(d.def2).toBe(16) // 50 x 33 / 100 = 16.5
    expect(d.stats.str).toBe(0) // 1 - 5, never below 0
    expect(d.flee).toBe(32) // 30 + 1 + 1
  })

  it('caps hard defence at 99, after refine and the percentage', () => {
    const armoured = (defense: number): GameData => ({
      ...data,
      item: (id) => {
        const found = data.item(id)
        return found !== undefined && id === chainMail ? { ...found, defense } : found
      }
    })
    // 95 + 7 (refine +10: (700 + 50) / 100) = 102 -> 99.
    expect(derive('Novice', {}, { armor: { item: chainMail, refine: 10 } }, {}, armoured(95)).def).toBe(99)
    // 200 is first held to 127 (8-bit), + 7 = 134 -> 99.
    expect(derive('Novice', {}, { armor: { item: chainMail, refine: 10 } }, {}, armoured(200)).def).toBe(99)
    // With Masamune the percentage comes before the cap: 134 x 33 / 100 = 44.22.
    const gear: Gear = { armor: { item: chainMail, refine: 10 }, rightHand: { item: item('Masamune') } }
    expect(derive('Novice', {}, gear, {}, armoured(200)).def).toBe(44)
  })
})

describe('computeDerived: max HP and SP', () => {
  const at99 = { baseLevel: 99 }

  it('level 99 Knight and Lord Knight with stat points at 1', () => {
    // A Knight has VIT +1 from job level 1, so VIT is 2: 7978 x 1.02 = 8137.56. INT stays 1: 307 x 1.01 = 310.07.
    const knight = derive('Knight', {}, {}, at99)
    expect(knight.stats.vit).toBe(2)
    expect([knight.maxHp, knight.maxSp]).toEqual([8137, 310])
    // A Lord Knight's job level 1 bonus is STR: 7978 x 1.01 x 1.25 = 10072.225; 307 x 1.01 x 1.25 = 387.5875.
    const lord = derive('Lord_Knight', {}, {}, at99)
    expect(lord.stats.vit).toBe(1)
    expect([lord.maxHp, lord.maxSp]).toEqual([10072, 387])
  })

  it('gives one extra HP per VIT from equipment, but not per VIT from cards', () => {
    // Necklace: VIT +2. VIT 4: 7978 x 1.04 = 8297.12; + 2 = 8299.12.
    expect(derive('Knight', {}, { accessoryLeft: { item: item('Necklace') } }, at99).maxHp).toBe(8299)
    // Fabre Card: VIT +1, max HP +100. VIT 3: 7978 x 1.03 = 8217.34; + 0 + 100 = 8317.34.
    expect(derive('Knight', {}, { rightHand: { item: item('Sword'), cards: [item('Fabre_Card')] } }, at99).maxHp).toBe(8317)
  })

  it('adds flat bonuses, then the percentage', () => {
    // Pupa Card +700, Pecopeco Card +10%: (8137.56 + 700) x 1.1 = 9721.316.
    const gear: Gear = { armor: { item: item('Cotton_Shirt'), cards: [item('Pupa_Card'), item('Pecopeco_Card')] } }
    expect(derive('Knight', {}, gear, at99).maxHp).toBe(9721)
  })
})

describe('computeDerived: weapons', () => {
  it('bare hands are a Neutral fist of level 0 with attack 0 and reach 1', () => {
    expect(derive('Swordman')).toMatchObject({
      weaponAtk: 0,
      weaponLevel: 0,
      weaponType: 'Fist',
      weaponElement: 'Neutral',
      weaponRefine: 0,
      leftWeapon: null,
      arrowAtk: 0,
      attackRangeCells: 1,
      attackMotionMs: 398 // Swordman fist 400 - 400 x 5 / 1000
    })
  })

  it('reads a two-handed weapon', () => {
    const d = derive('Knight', {}, { rightHand: { item: item('Claymore'), refine: 5 } })
    expect(d).toMatchObject({ weaponAtk: 180, weaponLevel: 3, weaponType: '2hSword', weaponRefine: 5, leftWeapon: null })
    // Refine attack stays out of weapon attack: level 3 at +5 is 2500 hundredths.
    expect(d.bonuses.refine?.weaponAtk).toBe(25)
  })

  it('keeps arrow attack apart, takes the arrow element, and counts DEX first for base attack', () => {
    const stats = { str: 10, dex: 50 }
    const d = derive('Archer', stats, { rightHand: { item: item('Bow') }, ammo: { item: item('Fire_Arrow') } })
    expect(d).toMatchObject({ weaponAtk: 15, weaponType: 'Bow', weaponElement: 'Fire', arrowAtk: 30, attackRangeCells: 5 })
    expect(d.baseAtk).toBe(77) // 50 + (50/10)^2 + 10/5 + 1/5
    // The same arrows next to a knife: the knife stays Neutral and STR counts first.
    const knife = derive('Archer', stats, { rightHand: { item: item('Knife') }, ammo: { item: item('Fire_Arrow') } })
    expect(knife).toMatchObject({ weaponType: 'Dagger', weaponElement: 'Neutral', arrowAtk: 30, attackRangeCells: 1 })
    expect(knife.baseAtk).toBe(21) // 10 + 1 + 50/5 + 0
  })

  it('reads both weapons of a dual wielder and slows the attack', () => {
    const gear: Gear = { rightHand: { item: item('Knife') }, leftHand: { item: item('Main_Gauche'), refine: 4 } }
    const d = derive('Assassin', {}, gear)
    expect(d).toMatchObject({ weaponAtk: 17, weaponType: 'Dagger', weaponLevel: 1 })
    expect(d.leftWeapon).toEqual({ atk: 43, level: 1, type: 'Dagger', element: 'Neutral', refine: 4 })
    // Assassin job level 1 gives AGI +1. (500 + 500) x 7 / 10 = 700; 700 x (4 x 2 + 1) / 1000 = 6.3 -> 6.
    expect(d.attackMotionMs).toBe(694)
  })

  it('a weapon in the left hand alone is the left weapon and sets the speed', () => {
    const d = derive('Assassin', {}, { leftHand: { item: item('Knife') } })
    expect(d).toMatchObject({ weaponAtk: 0, weaponType: 'Fist' })
    expect(d.leftWeapon?.type).toBe('Dagger')
    expect(d.attackMotionMs).toBe(496) // 500 - 500 x 9 / 1000 (4.5 -> 4)
  })
})

describe('computeDerived: attack speed', () => {
  it('Swordman with a one-handed sword, AGI 1 and DEX 1', () => {
    // 550 - 550 x 5 / 1000 (2.75 -> 2) = 548; twice that between attacks; (2000 - 548) / 10 = 145.2.
    const d = derive('Swordman', {}, { rightHand: { item: item('Sword') } })
    expect(d).toMatchObject({ attackMotionMs: 548, attackDelayMs: 1096, aspd: 145 })
  })

  it('applies the percentage bonuses of gear', () => {
    // Doppelganger Card: 10% faster. 548 x 900 / 1000 = 493.2.
    const d = derive('Swordman', {}, { rightHand: { item: item('Sword'), cards: [item('Doppelganger_Card')] } })
    expect(d.attackMotionMs).toBe(493)
  })

  it('stops at ASPD 190: one attack every 200 ms', () => {
    const doppelganger = item('Doppelganger_Card')
    const four = [doppelganger, doppelganger, doppelganger, doppelganger]
    // AGI 100 with the job bonus: 500 - 500 x 499 / 1000 (249.5 -> 249) = 251; rate 200: 50.2 -> 50, held at 100.
    const gear: Gear = { rightHand: { item: item('Knife'), cards: four }, armor: { item: item('Cotton_Shirt'), cards: four } }
    const d = derive('Assassin', { agi: 99, dex: 99 }, gear)
    expect(d).toMatchObject({ attackMotionMs: 100, attackDelayMs: 200, aspd: 190 })
  })

  it('shows 200 - delay / 20, cut to a whole number', () => {
    for (const stats of [{ agi: 1 }, { agi: 40, dex: 30 }, { agi: 99, dex: 99 }]) {
      const d = derive('Swordman', stats, { rightHand: { item: item('Sword') } })
      expect(d.attackDelayMs).toBe(2 * d.attackMotionMs)
      expect(d.aspd).toBe(Math.floor(200 - d.attackDelayMs / 20))
    }
  })
})

describe('computeDerived: weight', () => {
  it('limit is the job base weight + STR x 300, with STR as raised with points', () => {
    // Swordman at job level 50 has STR bonuses; they do not count. 28000 + 50 x 300.
    const d = derive('Swordman', { str: 50 }, {}, { jobLevel: 50 })
    expect(d.stats.str).toBeGreaterThan(50)
    expect(d.weightLimit).toBe(43000)
  })

  it('carried weight counts worn pieces and consumables', () => {
    const d = derive('Swordman', {}, { rightHand: { item: item('Sword') } }, { carried: { [item('Red_Potion')]: 3 } })
    expect(d.weightCarried).toBe(710) // 500 + 3 x 70
  })
})

describe('computeDerived: never throws', () => {
  it('computes for a two-handed weapon with a shield left in the save', () => {
    const d = derive('Knight', {}, { rightHand: { item: item('Claymore') }, leftHand: { item: item('Guard') } })
    expect(d).toMatchObject({ weaponAtk: 180, weaponType: '2hSword', leftWeapon: null, def: 3 })
    // Knight job level 1 gives VIT only. 550 - 550 x 5 / 1000 (2.75 -> 2).
    expect(d.attackMotionMs).toBe(548)
  })

  it('computes for a two-handed weapon listed under both hands', () => {
    const { character, state } = dressed('Knight', { rightHand: { item: item('Claymore') } })
    const both: Character = { ...character, equipment: { rightHand: 'i1', leftHand: 'i1' } }
    expect(computeDerived(both, state, data)).toMatchObject({ weaponAtk: 180, weaponType: '2hSword', leftWeapon: null })
  })

  it('computes for an unknown job, unknown items and ids that lead nowhere', () => {
    const { character, state } = dressed('No_Such_Job', { armor: { item: 99999999 }, rightHand: { item: item('Sword'), cards: [88888888] } })
    const lost: Character = { ...character, equipment: { ...character.equipment, shoes: 'i999' }, baseLevel: 0, jobLevel: 0 }
    const d = computeDerived(lost, state, data)
    expect(d).toMatchObject({ maxHp: 1, maxSp: 1, weaponAtk: 25, attackMotionMs: 2000, attackDelayMs: 4000, aspd: 0, weightLimit: 300 })
  })

  it('does not change the character or the state', () => {
    const { character, state } = dressed('Knight', {
      rightHand: { item: item('Sword'), cards: [item('Andre_Card')], refine: 7 },
      armor: { item: item('Chain_Mail'), refine: 4 }
    })
    deepFreeze(character)
    deepFreeze(state)
    const first = computeDerived(character, state, data)
    expect(computeDerived(character, state, data)).toEqual(first)
  })
})
