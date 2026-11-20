import { describe, expect, it } from 'vitest'
import { actionForWeapon } from './action-map.ts'
import { haveRealSheets, readSheet, skipReason } from './real-sheets.ts'

describe.skipIf(!haveRealSheets)(`real sheets (${haveRealSheets ? 'found' : skipReason})`, () => {
  const body = (name: string) => readSheet(`players/${name}`)

  it('uses attack1 for bare hands', () => {
    expect(actionForWeapon(body('Swordman_m'), 'Fist')).toBe('attack1')
  })

  it('reads the swing from the body sheet, which differs by job', () => {
    expect(actionForWeapon(body('Swordman_m'), '1hSword')).toBe('attack2')
    expect(actionForWeapon(body('Swordman_m'), '2hSpear')).toBe('attack3')
    expect(actionForWeapon(body('Archer_m'), 'Bow')).toBe('attack2')
    expect(actionForWeapon(body('Thief_m'), 'Bow')).toBe('attack3')
    expect(actionForWeapon(body('Thief_m'), 'Dagger')).toBe('attack2')
    expect(actionForWeapon(body('Mage_m'), 'Staff')).toBe('attack2')
    expect(actionForWeapon(body('Mage_m'), 'Dagger')).toBe('attack3')
    expect(actionForWeapon(body('Novice_m'), '1hSword')).toBe('attack3')
  })

  it('falls back to attack2 when the sheet names no sound for the weapon', () => {
    expect(actionForWeapon(body('Assassin_m'), 'Katar')).toBe('attack2')
    expect(actionForWeapon(body('Swordman_m'), 'Bow')).toBe('attack2')
  })
})
