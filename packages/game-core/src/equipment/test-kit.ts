import { createCharacter } from '../character/create.ts'
import type { Character, EquipmentPiece, GameState, WornSlot } from '../state/types.ts'
import type { BonusSource, FlagKind, KeyedKind, RecordKind, TotalKind } from './bonus-homes.ts'
import { bonusRecords, bonusValue, hasBonus, modifierFor } from './bonus-set.ts'
import type { AttackKind, BonusSet, ResolvedBonus } from './bonus-set.ts'

/**
 * For tests only: the reading functions for every kind, also those no rule reads (`unread` in `BONUS_HOMES`), to look
 * at what gathering bonuses has stored. A rule must not use them: `bonus-set.ts` refuses such kinds on purpose.
 */
export const stored = {
  value: bonusValue as (set: BonusSet, kind: TotalKind, source?: BonusSource) => number,
  has: hasBonus as (set: BonusSet, kind: FlagKind, source?: BonusSource) => boolean,
  modifier: modifierFor as (set: BonusSet, kind: KeyedKind, key: string | number, attack?: AttackKind) => number,
  records: bonusRecords as unknown as <K extends RecordKind>(set: BonusSet, kind: K) => readonly ResolvedBonus<K>[]
}

/** For tests only: a short way to describe what a character wears. */
export type Gear = Partial<Record<WornSlot, { item: number; refine?: number; cards?: number[] }>>

/**
 * For tests only: a character wearing `gear`, and a game state whose storage holds those pieces. An `ammo` entry
 * is not a piece: it becomes the ammunition the character has in use.
 */
export function dressed(job: string, gear: Gear, changes: Partial<Character> = {}): { character: Character; state: GameState } {
  const pieces: Record<string, EquipmentPiece> = {}
  const equipment: Character['equipment'] = {}
  let next = 1
  for (const [slot, worn] of Object.entries(gear) as [WornSlot, NonNullable<Gear[WornSlot]>][]) {
    if (slot === 'ammo') continue
    const id = `i${next++}`
    pieces[id] = { id, itemId: worn.item, refine: worn.refine ?? 0, cards: worn.cards ?? [] }
    equipment[slot] = id
  }
  const character: Character = {
    ...createCharacter({ id: 'c1', name: 'Tester', gender: 'Male', hair: { style: 1, color: 1 } }),
    job,
    equipment,
    ammo: gear.ammo?.item ?? null,
    ...changes
  }
  const state: GameState = {
    version: 1,
    clockMs: 0,
    rngState: 1,
    nextIds: { character: 2, party: 1, piece: next },
    settings: { expRate: 100, dropRate: 100, debug: false },
    account: { zeny: 0, slots: 12, storage: { stacks: {}, pieces }, unlockedArrows: gear.ammo === undefined ? [] : [gear.ammo.item], autoSellRules: [] },
    characters: { [character.id]: character },
    parties: {},
    bosses: {}
  }
  return { character, state }
}
