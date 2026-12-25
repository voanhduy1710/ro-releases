import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import {
  appliesTo,
  bonusElement,
  bonusValue,
  grantedSkillLevel,
  modifierFor,
  refineBonus,
  statBonus
} from './bonus-set.ts'
import { collectBonuses } from './collect.ts'
import { effectWorks, gearEffects } from './effect-use.ts'
import { dressed, stored } from './test-kit.ts'
import type { Gear } from './test-kit.ts'
import type { Character } from '../state/types.ts'

const data = loadTestData()

const item = (aegisName: string): number => {
  const found = data.itemByName(aegisName)
  if (found === undefined) throw new Error(`no item ${aegisName} in the test data`)
  return found.id
}

const GUARD_SLOTTED = item('Guard_')
const ANUBIS_CARD = item('Anubis_Card')
const TSURUGI = item('Tsurugi')
const CLAYMORE = item('Claymore')
const KNIFE = item('Knife')
const BOW = item('Bow')
const FIRE_ARROW = item('Fire_Arrow')
const HYDRA_CARD = item('Hydra_Card')
const FABRE_CARD = item('Fabre_Card')
const GOAT_CARD = item('Goat_Card')
const COTTON_SHIRT = item('Cotton_Shirt')
const STAFF_OF_WING = item('Staff_Of_Wing')
const WING_OF_EAGLE = item('Wing_Of_Eagle')
const ACADEMY_BADGE = item('Academy_Badge')
const SHELTER_RESISTANCE = item('Shelter_Resistance')
const HEADSET = item('Headset')
const CUTLAS = item('Cutlas')
const DRAGON_SLAYER = item('Dragon_Slayer')
const DRAGON_KILLER = item('Dragon_Killer')
const DRAGON_BREATH = item('Dragon_Breath')
const ICE_FALCHION = item('Ice_Falchon')

function collect(job: string, gear: Gear, changes: Partial<Character> = {}) {
  const { character, state } = dressed(job, gear, changes)
  return collectBonuses(character, state, data)
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const inner of Object.values(value)) deepFreeze(inner)
  }
  return value
}

describe('collectBonuses: gear and cards', () => {
  it('gives nothing to a character wearing nothing', () => {
    expect(collect('Novice', {})).toEqual({ untranslated: [] })
  })

  it('a shield with Anubis Card takes 30% less damage from Angel monsters', () => {
    const set = collect('Knight', { leftHand: { item: GUARD_SLOTTED, cards: [ANUBIS_CARD] } })
    expect(modifierFor(set, 'damageReductionFromRace', 'Angel')).toBe(30)
    expect(modifierFor(set, 'damageReductionFromRace', 'Demon')).toBe(0)
    expect(set.untranslated).toEqual([])
  })

  it('adds up the same card worn twice', () => {
    const set = collect('Knight', { rightHand: { item: KNIFE, cards: [FABRE_CARD, FABRE_CARD] } })
    expect(statBonus(set, 'vit')).toBe(2)
    expect(bonusValue(set, 'maxHp')).toBe(200)
  })

  it("works out a card's condition against the refine level of the piece it sits in", () => {
    // Goat Card: +2 DEF and +5 MDEF while the armour is refined below +6.
    const low = collect('Knight', { armor: { item: COTTON_SHIRT, refine: 5, cards: [GOAT_CARD] } })
    const high = collect('Knight', { armor: { item: COTTON_SHIRT, refine: 6, cards: [GOAT_CARD] } })
    expect([bonusValue(low, 'def'), bonusValue(low, 'mdef')]).toEqual([2, 5])
    expect([bonusValue(high, 'def'), bonusValue(high, 'mdef')]).toEqual([0, 0])
  })

  it('applies an effect with a base level condition on one side of the limit only', () => {
    // Academy Badge: +400 HP and +200 SP while the base level is below 80.
    const at79 = collect('Novice', { accessoryLeft: { item: ACADEMY_BADGE } }, { baseLevel: 79 })
    const at80 = collect('Novice', { accessoryLeft: { item: ACADEMY_BADGE } }, { baseLevel: 80 })
    expect([bonusValue(at79, 'maxHp'), bonusValue(at79, 'maxSp')]).toEqual([400, 200])
    expect([bonusValue(at80, 'maxHp'), bonusValue(at80, 'maxSp')]).toEqual([0, 0])
  })

  it('counts a piece listed under several places once', () => {
    const { character, state } = dressed('Knight', { headTop: { item: HEADSET } })
    const twice = { ...character, equipment: { ...character.equipment, headMid: character.equipment.headTop! } }
    expect(modifierFor(collectBonuses(twice, state, data), 'statusResistance', 'Curse')).toBe(1000)
  })

  it('keeps skills lent by gear, and stores on-attack effects without firing them', () => {
    const cutlas = collect('Knight', { rightHand: { item: CUTLAS } })
    expect(grantedSkillLevel(cutlas, 5)).toBe(5)
    expect(statBonus(cutlas, 'str')).toBe(2)

    const falchion = collect('Knight', { rightHand: { item: ICE_FALCHION } })
    expect(bonusElement(falchion, 'attackElement')).toBe('Water')
    expect(stored.records(falchion, 'statusOnAttack').map((r) => [r.status, r.chance])).toEqual([
      ['Freeze', 500],
      ['Freeze', 10]
    ])
  })

  it('skips ids that lead nowhere instead of failing', () => {
    const { character, state } = dressed('Knight', { armor: { item: 99999999 }, shoes: { item: COTTON_SHIRT, cards: [88888888] } })
    const lost = { ...character, equipment: { ...character.equipment, garment: 'i404' } }
    expect(collectBonuses(lost, state, data)).toEqual({ untranslated: [] })
  })

  it('does not change the character or the state', () => {
    const { character, state } = dressed('Knight', {
      rightHand: { item: TSURUGI, refine: 7, cards: [HYDRA_CARD] },
      leftHand: { item: GUARD_SLOTTED, refine: 4, cards: [ANUBIS_CARD] }
    })
    deepFreeze(character)
    deepFreeze(state)
    expect(() => collectBonuses(character, state, data)).not.toThrow()
  })

  it('gives the same answer every time', () => {
    const gear: Gear = { rightHand: { item: ICE_FALCHION, refine: 8 }, leftHand: { item: GUARD_SLOTTED, cards: [ANUBIS_CARD] } }
    expect(collect('Knight', gear)).toEqual(collect('Knight', gear))
  })
})

describe('collectBonuses: partly translated items (Review Focus 1)', () => {
  it('applies what was translated and reports the item', () => {
    expect(data.item(SHELTER_RESISTANCE)?.fullyTranslated).toBe(false)
    const set = collect('Knight', { leftHand: { item: SHELTER_RESISTANCE } })
    expect(modifierFor(set, 'damageReductionFromElement', 'Fire')).toBe(20)
    expect(stored.value(set, 'meleeReflectPercent')).toBe(1)
    expect(set.untranslated).toEqual([SHELTER_RESISTANCE])
  })

  it('reports a partly translated card once, however many are worn', () => {
    const card = item('Incant_Samurai_Card')
    expect(data.item(card)?.fullyTranslated).toBe(false)
    const set = collect('Knight', { leftHand: { item: GUARD_SLOTTED, cards: [card] }, armor: { item: COTTON_SHIRT, cards: [card] } })
    expect(set.untranslated).toEqual([card])
    // Its on-removal heal needs map flags and has no typed form; the passive part is applied (twice, two cards).
    expect(stored.value(set, 'hpRegenPercent')).toBe(-200)
  })
})

describe('collectBonuses: translated but not yet active effects (Stage 6 Task 2)', () => {
  it('skips a timed bonus (autobonus), which is marked as missing without being called untranslated', () => {
    const card = item('Vanberk_Card')
    const vanberk = data.item(card)
    expect(vanberk?.effects.some((e) => e.kind === 'timedBonus')).toBe(true)
    expect(vanberk?.fullyTranslated).toBe(true)
    expect(gearEffects(vanberk!)).toMatchObject({ state: 'part', missing: [{ at: 'worn', effect: { kind: 'timedBonus' } }], untranslated: false })
    const set = collect('Knight', { leftHand: { item: GUARD_SLOTTED, cards: [card] } })
    const without = collect('Knight', { leftHand: { item: GUARD_SLOTTED } })
    // The plain stat bonus of the card applies; the timed one adds nothing yet.
    expect(statBonus(set, 'agi') + statBonus(set, 'str') + statBonus(set, 'dex')).toBeGreaterThan(
      statBonus(without, 'agi') + statBonus(without, 'str') + statBonus(without, 'dex')
    )
    expect(set.untranslated).toEqual([])
    expect(gearEffects(data.item(ANUBIS_CARD)!).state).toBe('works')
  })

  it('knows the timed bonus of a set as missing too (items 2135 + 2426)', () => {
    const set = data.combosFor(2135).find((c) => c.sets.some((s) => s.includes(2426)))
    expect(set?.effects.some((effect) => effect.kind === 'timedBonus' && !effectWorks(effect))).toBe(true)
  })
})

describe('collectBonuses: refine', () => {
  it('a +7 weapon of weapon level 3 adds the attack the refine table says', () => {
    const table = data.refine.find((t) => t.group === 'Weapon' && t.level === 3)
    const step = table?.steps.find((s) => s.level === 7)
    expect(data.item(TSURUGI)?.weaponLevel).toBe(3)
    expect(step).toMatchObject({ bonus: 3500, randomBonus: 1600 })

    const refine = refineBonus(collect('Knight', { rightHand: { item: TSURUGI, refine: 7 } }))
    expect(refine).toEqual({ weaponAtk: 35, weaponOverRefine: 16, leftWeaponAtk: 0, leftWeaponOverRefine: 0, armorDef: 0 })
  })

  it('has no over-refine bonus inside the safe limit, and nothing at +0', () => {
    expect(refineBonus(collect('Knight', { rightHand: { item: TSURUGI, refine: 5 } }))).toMatchObject({
      weaponAtk: 25,
      weaponOverRefine: 0
    })
    expect(collect('Knight', { rightHand: { item: TSURUGI } }).refine).toBeUndefined()
  })

  it('adds armour refine of all pieces before rounding', () => {
    // Each +1 is 0.7 defence: one piece rounds to 1, three pieces are 2.1 and round to 2, not 3.
    const one = collect('Knight', { armor: { item: COTTON_SHIRT, refine: 1 } })
    const three = collect('Knight', {
      armor: { item: COTTON_SHIRT, refine: 1 },
      leftHand: { item: GUARD_SLOTTED, refine: 1 },
      headTop: { item: HEADSET, refine: 1 }
    })
    expect(refineBonus(one).armorDef).toBe(1)
    expect(refineBonus(three).armorDef).toBe(2)
  })

  it('gives no refine bonus to an item that cannot be refined', () => {
    expect(data.item(SHELTER_RESISTANCE)?.refineable).toBe(false)
    expect(collect('Knight', { leftHand: { item: SHELTER_RESISTANCE, refine: 5 } }).refine).toBeUndefined()
  })

  it('treats a refine level above the table as its last level', () => {
    expect(refineBonus(collect('Knight', { rightHand: { item: TSURUGI, refine: 15 } })).weaponAtk).toBe(50)
  })
})

describe('collectBonuses: combos', () => {
  it('a two-item combo applies only when both items are worn', () => {
    // Staff of Wing + Wing of Eagle: movement speed +25%.
    const both = collect('Wizard', { rightHand: { item: STAFF_OF_WING }, garment: { item: WING_OF_EAGLE } })
    const staffOnly = collect('Wizard', { rightHand: { item: STAFF_OF_WING } })
    const capeOnly = collect('Wizard', { garment: { item: WING_OF_EAGLE } })
    expect(stored.value(both, 'moveSpeedPercent')).toBe(25)
    expect(stored.value(staffOnly, 'moveSpeedPercent')).toBe(0)
    expect(stored.value(capeOnly, 'moveSpeedPercent')).toBe(0)
    expect(bonusValue(staffOnly, 'matkPercent')).toBe(15)
  })

  it('a combo of cards counts the cards inside worn pieces', () => {
    const poring = item('Poring_Card')
    const partner = data.combosFor(poring).flatMap((c) => c.sets).find((s) => s.length === 2 && s.includes(poring))
    const other = partner?.find((id) => id !== poring)
    expect(other).toBeDefined()
    const set = collect('Knight', {
      armor: { item: COTTON_SHIRT, cards: [poring] },
      leftHand: { item: GUARD_SLOTTED, cards: [other!] }
    })
    const alone = collect('Knight', { armor: { item: COTTON_SHIRT, cards: [poring] } })
    expect(bonusValue(set, 'flee') - bonusValue(alone, 'flee')).toBe(18)
  })

  it('applies once for every complete set of a combo that has several sets', () => {
    // Dragon Breath with Dragon Slayer, and with Dragon Killer: each pair gives +5% against Dragon.
    const gear: Gear = { garment: { item: DRAGON_BREATH }, rightHand: { item: DRAGON_SLAYER } }
    const onePair = collect('Knight', gear)
    const twoPairs = collect('Knight', { ...gear, accessoryLeft: { item: DRAGON_KILLER } })
    expect(modifierFor(onePair, 'physicalDamageVsRace', 'Dragon')).toBe(15 + 5)
    expect(modifierFor(twoPairs, 'physicalDamageVsRace', 'Dragon')).toBe(15 + 5 + 5)
  })
})

describe('collectBonuses: left-hand weapon and ammunition', () => {
  it('keeps per-hand bonuses of a left-hand weapon and its cards apart, and the rest with everything else', () => {
    const set = collect('Assassin', {
      rightHand: { item: KNIFE, refine: 4, cards: [HYDRA_CARD] },
      leftHand: { item: KNIFE, refine: 10, cards: [HYDRA_CARD, HYDRA_CARD, FABRE_CARD] }
    })
    expect(modifierFor(set, 'physicalDamageVsRace', 'Demihuman')).toBe(20)
    expect(modifierFor(set, 'physicalDamageVsRace', 'Demihuman', undefined, 'leftWeapon')).toBe(40)
    expect(bonusValue(set, 'maxHp')).toBe(100)
    expect(bonusValue(set, 'maxHp', 'leftWeapon')).toBe(0)
    expect(refineBonus(set)).toMatchObject({ weaponAtk: 8, weaponOverRefine: 0, leftWeaponAtk: 20, leftWeaponOverRefine: 9 })
  })

  it('a shield in the left hand is ordinary gear', () => {
    const set = collect('Knight', { leftHand: { item: GUARD_SLOTTED, cards: [ANUBIS_CARD] } })
    expect(set.leftWeapon).toBeUndefined()
  })

  it('takes only attack bonuses from ammunition', () => {
    const set = collect('Hunter', { rightHand: { item: BOW }, ammo: { item: FIRE_ARROW } })
    expect(bonusElement(set, 'attackElement', 'ammo')).toBe('Fire')
    expect(bonusElement(set, 'attackElement')).toBeUndefined()
  })
})

describe('collectBonuses: illegal hands left in a save (Review Focus 3)', () => {
  it('still gathers bonuses for bare hands', () => {
    const set = collect('Knight', { armor: { item: COTTON_SHIRT, refine: 4 } })
    expect(refineBonus(set)).toMatchObject({ weaponAtk: 0, armorDef: 3 })
  })

  it('still gathers bonuses for a two-handed weapon together with a shield', () => {
    const set = collect('Knight', {
      rightHand: { item: CLAYMORE, refine: 7 },
      leftHand: { item: GUARD_SLOTTED, cards: [ANUBIS_CARD] }
    })
    expect(refineBonus(set).weaponAtk).toBe(35)
    expect(modifierFor(set, 'damageReductionFromRace', 'Angel')).toBe(30)
    expect(appliesTo(set, 'ignoreDefVsRace', 'Angel')).toBe(false)
  })
})
