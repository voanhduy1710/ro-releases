import { addBonus, emptyBonusSet } from '../equipment/bonus-set.ts'
import type { BonusSet, ResolvedBonusEffect } from '../equipment/bonus-set.ts'
import type { BonusSource } from '../equipment/bonus-homes.ts'
import type { Rng } from '../rng.ts'
import type { Combatant } from '../state/types.ts'

/** For tests only: a random source whose every roll is the lowest possible value. */
export const lowRolls: Rng = { next: () => 0, int: (min) => min, chance: () => true, state: () => 0 }

/** For tests only: a random source whose every roll is the highest possible value. */
export const highRolls: Rng = { next: () => 0.999999, int: (_min, max) => max, chance: () => false, state: () => 0 }

/** For tests only: a random source that fails the test when anything is rolled. */
export const noRolls: Rng = {
  next: () => fail(),
  int: () => fail(),
  chance: () => fail(),
  state: () => 0
}

function fail(): never {
  throw new Error('nothing should have been rolled')
}

/** For tests only: a bonus set holding these bonuses, each from ordinary gear unless a source is named. */
export function gearWith(...bonuses: (ResolvedBonusEffect | [BonusSource, ResolvedBonusEffect])[]): BonusSet {
  const set = emptyBonusSet()
  for (const entry of bonuses) {
    if (Array.isArray(entry)) addBonus(set, entry[0], entry[1])
    else addBonus(set, 'main', entry)
  }
  return set
}

const BLANK: Combatant = {
  kind: 'player',
  id: 'c1',
  mobId: null,
  level: 1,
  hp: 100,
  sp: 10,
  maxHp: 100,
  maxSp: 10,
  stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
  hit: 1,
  flee: 1,
  critical: 0,
  perfectDodge: 0,
  def: 0,
  def2: 0,
  mdef: 0,
  mdef2: 0,
  atkMin: 0,
  atkMax: 0,
  baseAtk: 0,
  matkMin: 0,
  matkMax: 0,
  weapon: { atk: 0, level: 0, type: 'Fist', element: 'Neutral', refine: 0 },
  leftWeapon: null,
  element: 'Neutral',
  elementLevel: 1,
  race: 'Demihuman',
  size: 'Medium',
  monsterClass: 'Normal',
  attackDelayMs: 1000,
  attackMotionMs: 500,
  attackRangeCells: 1,
  bonuses: emptyBonusSet(),
  statuses: {},
  attackersCount: 0
}

/** For tests only: a bare-handed player with every number at its lowest, changed as given. */
export function playerFighter(changes: Partial<Combatant> = {}): Combatant {
  return { ...BLANK, ...changes }
}

/** For tests only: a monster that is in no data file (`mobId` null), changed as given. */
export function monsterFighter(changes: Partial<Combatant> = {}): Combatant {
  return { ...BLANK, kind: 'monster', id: 'm1', race: 'Formless', ...changes }
}
