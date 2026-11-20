import type { EquipSlot } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import type { Character, WornSlot } from '../state/types.ts'
import { dressed } from './test-kit.ts'
import type { Gear } from './test-kit.ts'
import { canWear } from './wear.ts'

const data = loadTestData()

const item = (aegisName: string) => {
  const found = data.itemByName(aegisName)
  if (found === undefined) throw new Error(`no item ${aegisName} in the test data`)
  return found
}

/** The kind of refusal, or null when the item may be worn. */
function tryWear(
  job: string,
  aegisName: string,
  slot: EquipSlot | WornSlot,
  gear: Gear = {},
  changes: Partial<Character> = {}
): string | null {
  const { character, state } = dressed(job, gear, { baseLevel: 99, ...changes })
  return canWear(character, item(aegisName), slot, state, data)?.kind ?? null
}

const GUARD = item('Guard').id
const CLAYMORE = item('Claymore').id
const KNIFE = item('Knife').id
const BOW = item('Bow').id

describe('canWear: job, tier, level, gender', () => {
  it('refuses a Knight-only sword on a Mage', () => {
    expect(item('Flamberge').jobs).toEqual(['Knight', 'Crusader'])
    expect(tryWear('Mage', 'Flamberge', 'rightHand')).toBe('wrongJob')
    expect(tryWear('Knight', 'Flamberge', 'rightHand')).toBeNull()
    expect(tryWear('Lord_Knight', 'Flamberge', 'rightHand')).toBeNull()
  })

  it('refuses a transcendent-only item on a normal job', () => {
    expect(item('Altas_Weapon').tiers).toEqual(['transcendent'])
    expect(tryWear('Knight', 'Altas_Weapon', 'rightHand')).toBe('wrongTier')
    expect(tryWear('Lord_Knight', 'Altas_Weapon', 'rightHand')).toBeNull()
  })

  it('refuses below the item level and allows at it', () => {
    expect(item('Claymore').equipLevelMin).toBe(33)
    expect(tryWear('Knight', 'Claymore', 'rightHand', {}, { baseLevel: 32 })).toBe('levelTooLow')
    expect(tryWear('Knight', 'Claymore', 'rightHand', {}, { baseLevel: 33 })).toBeNull()
  })

  it('refuses gear made for the other gender', () => {
    expect(item('Violin').gender).toBe('Male')
    expect(tryWear('Bard', 'Violin', 'rightHand', {}, { gender: 'Female' })).toBe('wrongGender')
    expect(tryWear('Bard', 'Violin', 'rightHand', {}, { gender: 'Male' })).toBeNull()
  })

  it('refuses things that are not equipment, and a job the data does not know', () => {
    expect(tryWear('Knight', 'Anubis_Card', 'leftHand')).toBe('notEquipment')
    expect(tryWear('Knight', 'Red_Potion', 'rightHand')).toBe('notEquipment')
    expect(tryWear('No_Such_Job', 'Guard', 'leftHand')).toBe('wrongJob')
  })
})

describe('canWear: places and hands', () => {
  it('refuses a place the item does not go in', () => {
    expect(tryWear('Knight', 'Cotton_Shirt', 'shoes')).toBe('wrongSlot')
    expect(tryWear('Knight', 'Cotton_Shirt', 'armor')).toBeNull()
  })

  it('lets an accessory go in either accessory place', () => {
    expect(tryWear('Knight', 'Clip', 'accessory')).toBeNull()
    expect(tryWear('Knight', 'Clip', 'accessoryLeft')).toBeNull()
    expect(tryWear('Knight', 'Clip', 'accessoryRight')).toBeNull()
  })

  it('refuses a shield while a two-handed sword is held', () => {
    expect(tryWear('Knight', 'Guard', 'leftHand', { rightHand: { item: CLAYMORE } })).toBe('handsFull')
    expect(tryWear('Knight', 'Guard', 'leftHand', { rightHand: { item: item('Flamberge').id } })).toBeNull()
  })

  it('refuses a two-handed sword while a shield is held, but lets it replace another weapon', () => {
    expect(tryWear('Knight', 'Claymore', 'rightHand', { leftHand: { item: GUARD } })).toBe('handsFull')
    expect(tryWear('Knight', 'Claymore', 'rightHand', { rightHand: { item: item('Flamberge').id } })).toBeNull()
    expect(tryWear('Knight', 'Claymore', 'rightHand', { rightHand: { item: CLAYMORE } })).toBeNull()
  })

  it('allows a second weapon in the left hand only for dual wielders', () => {
    const rightKnife: Gear = { rightHand: { item: KNIFE } }
    expect(tryWear('Assassin', 'Knife', 'leftHand', rightKnife)).toBeNull()
    expect(tryWear('Assassin_Cross', 'Knife', 'leftHand', rightKnife)).toBeNull()
    expect(tryWear('Thief', 'Knife', 'leftHand', rightKnife)).toBe('wrongSlot')
    expect(tryWear('Knight', 'Sword', 'leftHand', rightKnife)).toBe('wrongSlot')
  })

  it('does not let a dual wielder hold a second weapon beside a katar, or a mace as second weapon', () => {
    expect(tryWear('Assassin', 'Knife', 'leftHand', { rightHand: { item: item('Jur').id } })).toBe('handsFull')
    expect(tryWear('Assassin', 'Jur', 'rightHand', { leftHand: { item: KNIFE } })).toBe('handsFull')
    expect(item('Club').weaponType).toBe('Mace')
    expect(tryWear('Assassin', 'Club', 'leftHand')).not.toBeNull()
  })

  it('allows anything sensible on bare hands (Review Focus 3)', () => {
    expect(tryWear('Knight', 'Claymore', 'rightHand')).toBeNull()
    expect(tryWear('Knight', 'Guard', 'leftHand')).toBeNull()
  })
})

describe('canWear: ammunition', () => {
  it('needs the weapon the ammunition is for', () => {
    expect(tryWear('Hunter', 'Fire_Arrow', 'ammo', { rightHand: { item: BOW } })).toBeNull()
    expect(tryWear('Hunter', 'Fire_Arrow', 'ammo', { rightHand: { item: KNIFE } })).toBe('wrongAmmo')
    expect(tryWear('Hunter', 'Fire_Arrow', 'ammo')).toBe('wrongAmmo')
  })
})

describe('canWear: never changes its inputs', () => {
  it('leaves the character and state as they were', () => {
    const { character, state } = dressed('Knight', { rightHand: { item: CLAYMORE } }, { baseLevel: 99 })
    const before = JSON.stringify({ character, state })
    canWear(character, item('Guard'), 'leftHand', state, data)
    expect(JSON.stringify({ character, state })).toBe(before)
  })
})
