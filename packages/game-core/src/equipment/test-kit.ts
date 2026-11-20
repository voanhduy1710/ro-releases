import { createCharacter } from '../character/create.ts'
import type { Character, EquipmentPiece, GameState, WornSlot } from '../state/types.ts'

/** For tests only: a short way to describe what a character wears. */
export type Gear = Partial<Record<WornSlot, { item: number; refine?: number; cards?: number[] }>>

/** For tests only: a character wearing `gear`, and a game state whose storage holds those pieces. */
export function dressed(job: string, gear: Gear, changes: Partial<Character> = {}): { character: Character; state: GameState } {
  const pieces: Record<string, EquipmentPiece> = {}
  const equipment: Character['equipment'] = {}
  let next = 1
  for (const [slot, worn] of Object.entries(gear) as [WornSlot, NonNullable<Gear[WornSlot]>][]) {
    const id = `i${next++}`
    pieces[id] = { id, itemId: worn.item, refine: worn.refine ?? 0, cards: worn.cards ?? [] }
    equipment[slot] = id
  }
  const character: Character = {
    ...createCharacter({ id: 'c1', name: 'Tester', gender: 'Male', hair: { style: 1, color: 1 } }),
    job,
    equipment,
    ...changes
  }
  const state: GameState = {
    version: 1,
    clockMs: 0,
    rngState: 1,
    nextIds: { character: 2, party: 1, piece: next },
    settings: { expRate: 100, dropRate: 100, debug: false },
    account: { zeny: 0, slots: 12, storage: { stacks: {}, pieces }, unlockedArrows: [], autoSellRules: [] },
    characters: { [character.id]: character },
    parties: {},
    bosses: {}
  }
  return { character, state }
}
