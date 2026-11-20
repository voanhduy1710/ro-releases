import { describe, expect, it } from 'vitest'
import { createCharacter } from '../character/create.ts'
import { loadTestData } from '../data/test-data.ts'
import { clampHpSp, maxHp, maxSp, withFullHpSp } from './hp-sp.ts'
import type { PoolInput } from './hp-sp.ts'

const data = loadTestData()
const knight = data.job('Knight')
const lordKnight = data.job('Lord_Knight')

const plain = (base: number | undefined, stat: number, changes: Partial<PoolInput> = {}): PoolInput => ({
  base,
  stat,
  transcendent: false,
  statFromEquipment: 0,
  flat: 0,
  percent: 0,
  ...changes
})

describe('maxHp / maxSp', () => {
  it('gives a level 99 Knight with VIT 1 its base HP x 1.01, and a Lord Knight 1.25 times that', () => {
    expect(knight?.baseHp[98]).toBe(7978)
    expect(lordKnight?.baseHp[98]).toBe(7978)
    // 7978 x 1.01 = 8057.78 -> 8057.
    expect(maxHp(plain(knight?.baseHp[98], 1))).toBe(8057)
    expect(maxHp(plain(knight?.baseHp[98], 1))).toBe(Math.floor(7978 * 1.01))
    // The fraction is cut once, at the end: 8057.78 x 1.25 = 10072.225 -> 10072 (not 8057 x 1.25 = 10071).
    expect(maxHp(plain(lordKnight?.baseHp[98], 1, { transcendent: true }))).toBe(10072)
  })

  it('does the same for SP with INT', () => {
    expect(knight?.baseSp[98]).toBe(307)
    // 307 x 1.01 = 310.07 -> 310; x 1.25 = 387.5875 -> 387.
    expect(maxSp(plain(knight?.baseSp[98], 1))).toBe(310)
    expect(maxSp(plain(lordKnight?.baseSp[98], 1, { transcendent: true }))).toBe(387)
    // INT 99: 307 x 1.99 = 610.93 -> 610.
    expect(maxSp(plain(knight?.baseSp[98], 99))).toBe(610)
  })

  it('adds stat from equipment and flat bonuses before the percentage', () => {
    // 7978 x 1.5 = 11967; + 2 (VIT from equipment) + 700 = 12669; + 10% = 13935.9 -> 13935.
    expect(maxHp(plain(7978, 50, { statFromEquipment: 2, flat: 700, percent: 10 }))).toBe(13935)
  })

  it('stays between 1 and the cap', () => {
    expect(maxHp(plain(40, 1, { flat: -5000 }))).toBe(1)
    expect(maxHp(plain(40, 1, { percent: -100 }))).toBe(1)
    expect(maxHp(plain(300000, 99))).toBe(330000)
    expect(maxSp(plain(900000, 99))).toBe(1000000)
    expect(maxHp(plain(undefined, 50))).toBe(1)
  })

  it('level 1 Novice with every stat at 1: 40 x 1.01 = 40.4 -> 40 HP, 11 x 1.01 = 11.11 -> 11 SP', () => {
    expect(maxHp(plain(data.job('Novice')?.baseHp[0], 1))).toBe(40)
    expect(maxSp(plain(data.job('Novice')?.baseSp[0], 1))).toBe(11)
  })
})

describe('withFullHpSp / clampHpSp', () => {
  const character = createCharacter({ id: 'c1', name: 'Tester', gender: 'Male', hair: { style: 1, color: 1 } })
  const derived = { maxHp: 40, maxSp: 11 }

  it('fills HP and SP without changing the character it was given', () => {
    const full = withFullHpSp(character, derived)
    expect([full.hp, full.sp]).toEqual([40, 11])
    expect([character.hp, character.sp]).toEqual([1, 1])
  })

  it('brings HP and SP back inside 0 to the maximum', () => {
    expect(clampHpSp({ ...character, hp: 500, sp: 500 }, derived)).toMatchObject({ hp: 40, sp: 11 })
    expect(clampHpSp({ ...character, hp: -3, sp: -1 }, derived)).toMatchObject({ hp: 0, sp: 0 })
    expect(clampHpSp({ ...character, hp: 0, sp: 5 }, derived)).toMatchObject({ hp: 0, sp: 5 })
    expect(clampHpSp(character, derived)).toBe(character)
  })
})
