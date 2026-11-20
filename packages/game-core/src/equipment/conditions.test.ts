import type { Condition } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createRng } from '../rng.ts'
import type { Character } from '../state/types.ts'
import { evalCondition } from './conditions.ts'
import { dressed } from './test-kit.ts'
import type { Gear } from './test-kit.ts'
import { effectContext } from './worn.ts'

const data = loadTestData()
const TSURUGI = 1119
const KNIFE = 1201
const BOW = 1701
const GUARD_SLOTTED = 2102
const ANUBIS_CARD = 4138
const PORING_CARD = 4001

function holds(condition: Condition, job: string, gear: Gear = {}, changes: Partial<Character> = {}): boolean {
  const { character, state } = dressed(job, gear, changes)
  return evalCondition(condition, effectContext(character, state, data), createRng(1))
}

describe('evalCondition', () => {
  it('compares amounts: base level 70 or more holds at 70 and not at 69', () => {
    const atLeast70: Condition = { kind: 'compare', left: { kind: 'baseLevel' }, op: 'ge', right: 70 }
    expect(holds(atLeast70, 'Knight', {}, { baseLevel: 70 })).toBe(true)
    expect(holds(atLeast70, 'Knight', {}, { baseLevel: 69 })).toBe(false)
  })

  it('knows every comparison', () => {
    const compare = (op: Extract<Condition, { kind: 'compare' }>['op'], right: number): Condition => ({
      kind: 'compare',
      left: { kind: 'baseLevel' },
      op,
      right
    })
    const at50 = (c: Condition) => holds(c, 'Novice', {}, { baseLevel: 50 })
    expect([at50(compare('eq', 50)), at50(compare('eq', 51))]).toEqual([true, false])
    expect([at50(compare('ne', 51)), at50(compare('ne', 50))]).toEqual([true, false])
    expect([at50(compare('lt', 51)), at50(compare('lt', 50))]).toEqual([true, false])
    expect([at50(compare('le', 50)), at50(compare('le', 49))]).toEqual([true, false])
    expect([at50(compare('gt', 49)), at50(compare('gt', 50))]).toEqual([true, false])
    expect([at50(compare('ge', 50)), at50(compare('ge', 51))]).toEqual([true, false])
  })

  it('matches jobs exactly, by base job and by first-job line', () => {
    const job = (match: 'exact' | 'base' | 'first', name: string): Condition => ({ kind: 'job', match, jobs: [name] })
    expect(holds(job('exact', 'Knight'), 'Knight')).toBe(true)
    expect(holds(job('exact', 'Knight'), 'Lord_Knight')).toBe(false)
    expect(holds(job('base', 'Knight'), 'Lord_Knight')).toBe(true)
    expect(holds(job('base', 'Knight'), 'Crusader')).toBe(false)
    expect(holds(job('first', 'Swordman'), 'Lord_Knight')).toBe(true)
    expect(holds(job('first', 'Swordman'), 'Wizard')).toBe(false)
    expect(holds(job('exact', 'Knight'), 'No_Such_Job')).toBe(false)
  })

  it('looks at the weapon in the right hand; bare hands match nothing', () => {
    const swords: Condition = { kind: 'weaponType', types: ['1hSword', '2hSword'] }
    expect(holds(swords, 'Knight', { rightHand: { item: TSURUGI } })).toBe(true)
    expect(holds(swords, 'Hunter', { rightHand: { item: BOW } })).toBe(false)
    expect(holds(swords, 'Knight')).toBe(false)
    expect(holds({ kind: 'weaponType', types: ['Dagger'] }, 'Assassin', { leftHand: { item: KNIFE } })).toBe(false)
  })

  it('sees worn items and the cards inside them', () => {
    const gear: Gear = { leftHand: { item: GUARD_SLOTTED, cards: [ANUBIS_CARD] } }
    expect(holds({ kind: 'wearing', itemIds: [GUARD_SLOTTED] }, 'Knight', gear)).toBe(true)
    expect(holds({ kind: 'wearing', itemIds: [GUARD_SLOTTED, ANUBIS_CARD] }, 'Knight', gear)).toBe(true)
    expect(holds({ kind: 'wearing', itemIds: [GUARD_SLOTTED, PORING_CARD] }, 'Knight', gear)).toBe(false)
    expect(holds({ kind: 'wearing', itemIds: [ANUBIS_CARD, ANUBIS_CARD] }, 'Knight', gear)).toBe(false)
  })

  it('combines with all, any and not', () => {
    const yes: Condition = { kind: 'compare', left: 1, op: 'eq', right: 1 }
    const no: Condition = { kind: 'not', of: yes }
    expect(holds(no, 'Novice')).toBe(false)
    expect(holds({ kind: 'all', of: [yes, yes] }, 'Novice')).toBe(true)
    expect(holds({ kind: 'all', of: [yes, no] }, 'Novice')).toBe(false)
    expect(holds({ kind: 'any', of: [no, yes] }, 'Novice')).toBe(true)
    expect(holds({ kind: 'any', of: [no, no] }, 'Novice')).toBe(false)
  })
})
