import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { computeDerived } from '../derive/derived.ts'
import { dressed } from '../equipment/test-kit.ts'
import type { Gear } from '../equipment/test-kit.ts'
import type { Character } from '../state/types.ts'
import '../statuses/jobs/monk.ts'
import { toCombatant } from './combatant.ts'
import { monsterCombatant } from './monster.ts'
import { physicalDamage } from './physical.ts'
import { highRolls, lowRolls } from './test-kit.ts'

const data = loadTestData()
const PORING = 1002

const item = (aegisName: string): number => {
  const found = data.itemByName(aegisName)
  if (found === undefined) throw new Error(`no item ${aegisName} in the test data`)
  return found.id
}

function fighter(job: string, gear: Gear, changes: Partial<Character> = {}) {
  const { character, state } = dressed(job, gear, changes)
  const derived = computeDerived(character, state, data)
  return { character, derived, combatant: toCombatant(character, derived) }
}

describe('toCombatant', () => {
  it('copies the character and its derived stats into a fighter', () => {
    const { character, derived, combatant } = fighter('Novice', { rightHand: { item: item('Knife') } }, { hp: 30, sp: 5 })
    expect(combatant).toMatchObject({
      kind: 'player', id: character.id, mobId: null, level: 1, hp: 30, sp: 5,
      maxHp: derived.maxHp, maxSp: derived.maxSp, stats: derived.stats,
      hit: derived.hit, flee: derived.flee, critical: derived.critical, perfectDodge: derived.perfectDodge,
      def: derived.def, def2: derived.def2, mdef: derived.mdef, mdef2: derived.mdef2,
      atkMin: 0, atkMax: 17, baseAtk: derived.baseAtk, matkMin: derived.matkMin, matkMax: derived.matkMax,
      weapon: { atk: 17, level: 1, type: 'Dagger', element: 'Neutral', refine: 0 },
      leftWeapon: null, arrowAtk: 0,
      element: 'Neutral', elementLevel: 1, race: 'Demihuman', size: 'Medium', monsterClass: 'Normal',
      attackDelayMs: derived.attackDelayMs, attackMotionMs: derived.attackMotionMs, attackRangeCells: 1,
      statuses: {}, attackersCount: 0
    })
    expect(combatant.bonuses).toBe(derived.bonuses)
  })

  it('is bare-handed without a weapon', () => {
    const { combatant } = fighter('Novice', {})
    expect(combatant.weapon).toEqual({ atk: 0, level: 0, type: 'Fist', element: 'Neutral', refine: 0 })
    expect(combatant.atkMax).toBe(0)
  })

  it('carries the arrow’s attack apart from the bow’s, and the arrow’s element on the weapon', () => {
    const { combatant } = fighter('Archer', { rightHand: { item: item('Bow') }, ammo: { item: item('Fire_Arrow') } })
    expect(combatant.weapon).toEqual({ atk: 15, level: 1, type: 'Bow', element: 'Fire', refine: 0 })
    expect(combatant.arrowAtk).toBe(30)
  })

  it('does not share its stats or weapon objects with the derived stats', () => {
    const { derived, combatant } = fighter('Novice', { rightHand: { item: item('Knife') } })
    expect(combatant.stats).not.toBe(derived.stats)
    expect(combatant.stats).toEqual(derived.stats)
  })

  it('a level 1 Novice with a Knife against a Poring, from the real data', () => {
    const { combatant } = fighter('Novice', { rightHand: { item: item('Knife') } })
    const mob = data.mob(PORING)
    if (mob === undefined) throw new Error('no Poring in the test data')
    const poring = monsterCombatant(mob, 'm1')
    // Every stat 1: base attack = 1 + 0 + 1/5 + 1/5 = 1.  Knife: attack 17, level 1, dagger (75% on medium).
    // Poring: defence 0, VIT 1 (soft defence exactly 1), Water level 1 (Neutral does 100%).
    // low:  min = DEX 1;  1 × 75 / 100 = 0, + 1 = 1  → 1 − 1 = 0 → floor 1
    // high: 16 × 75 / 100 = 12, + 1 = 13 → 13 − 1 = 12
    expect(physicalDamage(combatant, poring, { critical: false }, lowRolls, data)).toBe(1)
    expect(physicalDamage(combatant, poring, { critical: false }, highRolls, data)).toBe(12)
    // critical: 17 × 75 / 100 = 12 (12.75), + 1 = 13, defence ignored
    expect(physicalDamage(combatant, poring, { critical: true }, lowRolls, data)).toBe(13)
  })

  describe('katar critical (status.cpp:6146-6150)', () => {
    const stats = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 30 }
    it('doubles the critical: LUK 30 gives 110, a katar 220', () => {
      const katar = fighter('Assassin', { rightHand: { item: item('Jur') } }, { stats })
      const knife = fighter('Assassin', { rightHand: { item: item('Knife') } }, { stats })
      expect(knife.derived.critical).toBe(110)
      expect(katar.derived.critical).toBe(220)
      expect(katar.combatant.critical).toBe(220)
    })
    it('doubles a status bonus too: Explosion Spirits level 1 (+100) gives (110 + 100) x 2', () => {
      const statuses = { Explosionspirits: { level: 1, endsAtMs: 10_000 } }
      const katar = fighter('Assassin', { rightHand: { item: item('Jur') } }, { stats, statuses })
      const knife = fighter('Assassin', { rightHand: { item: item('Knife') } }, { stats, statuses })
      expect(katar.combatant.critical).toBe(420)
      expect(knife.combatant.critical).toBe(210)
    })
  })
})
