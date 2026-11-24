import type { EquipSlot, Item } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Character, EquipmentPiece, GameState, WornSlot } from '../state/types.ts'
import type { BonusSource } from './bonus-homes.ts'
import { statusEntry } from '../statuses/registry.ts'

/**
 * The order in which the reference walks the equipment places (`enum equip_index`, reference/src/map/pc.hpp:75-89).
 * It matters for bonuses where the last one wins, such as the attack element. Ammunition comes last.
 */
export const WORN_ORDER: readonly WornSlot[] = [
  'accessoryLeft',
  'accessoryRight',
  'shoes',
  'garment',
  'headLow',
  'headMid',
  'headTop',
  'armor',
  'leftHand',
  'rightHand',
  'costumeHeadTop',
  'costumeHeadMid',
  'costumeHeadLow',
  'costumeGarment',
  'ammo'
]

/** One worn piece with its data looked up. */
export type WornPiece = {
  slot: WornSlot
  piece: EquipmentPiece
  item: Item
  /** The cards in it that the data knows, in slot order. */
  cards: Item[]
  /** Whose bonuses these are: a weapon held only in the left hand, the ammunition, or ordinary gear. */
  source: BonusSource
}

/** What an effect is worked out against: the character and everything it wears. */
export type EffectContext = {
  character: Character
  data: GameData
  worn: readonly WornPiece[]
  /** Refine level of the item carrying the effect; for a card, of the piece it sits in; 0 for a combo. */
  refine: number
  /**
   * Intimacy of the character's pet, for the `petIntimacy` operand (stage 6 Task 4b, `companions/pet-bonus.ts`).
   * Left out (read as 0) where no state is at hand.
   */
  petIntimacy?: number
}

/**
 * Everything the character wears, in the reference's order. A piece listed under several places counts once, under
 * the first of them (`pc_is_same_equip_index`, pc.cpp:15308-15327). Ids that lead nowhere are skipped, so a damaged
 * save still gives an answer.
 *
 * Ammunition is not a piece in the storage: the character names an unlocked arrow type (`Character.ammo`), and
 * the entry for it is made up here, unrefined and without cards, so the bonus rules see it as worn.
 */
export function wornPieces(character: Character, state: GameState, data: GameData): WornPiece[] {
  const worn: WornPiece[] = []
  const seen = new Set<string>()
  for (const slot of WORN_ORDER) {
    if (slot === 'ammo') continue
    const pieceId = character.equipment[slot]
    if (pieceId === undefined || seen.has(pieceId)) continue
    const piece = state.account.storage.pieces[pieceId]
    const item = piece === undefined ? undefined : data.item(piece.itemId)
    if (piece === undefined || item === undefined || isBroken(character, slot, item)) continue
    seen.add(pieceId)
    if (stripped(character, slot, item)) continue
    const cards = piece.cards.map((id) => data.item(id)).filter((card) => card !== undefined)
    worn.push({ slot, piece, item, cards, source: sourceOf(slot, item, pieceId, character) })
  }
  const ammo = character.ammo === null ? undefined : data.item(character.ammo)
  if (ammo !== undefined && ammo.type === 'Ammo') {
    worn.push({ slot: 'ammo', piece: { id: AMMO_PIECE_ID, itemId: ammo.id, refine: 0, cards: [] }, item: ammo, cards: [], source: 'ammo' })
  }
  return worn
}

/**
 * A piece broken in a fight (statuses/gear-break.ts) is not worn until it is repaired, as the reference unequips
 * it (skill.cpp:2014-2040); stage 5 plan default `gearRepairsAtRest`.
 */
function isBroken(character: Character, slot: WornSlot, item: Item): boolean {
  const statuses = character.statuses
  if (slot === 'rightHand' || slot === 'leftHand') return statuses[item.type === 'Weapon' ? 'BrokenWeapon' : 'BrokenShield'] !== undefined
  if (slot === 'armor') return statuses.BrokenArmor !== undefined
  return slot === 'headTop' && statuses.BrokenHelm !== undefined
}

/**
 * A strip status takes the piece off (status.cpp:10373-10433, `pc_unequipitem`): both weapons, a shield, the armour,
 * the upper headgear. The piece stays listed in `equipment`, so it is worn again when the status ends (plan default:
 * an idle party has nobody to put it back on).
 */
function stripped(character: Character, slot: WornSlot, item: Item): boolean {
  const statuses = character.statuses
  if (Object.keys(statuses).length === 0) return false
  const has = (name: string) => statusEntry(statuses, name) !== undefined
  if (slot === 'rightHand' || slot === 'leftHand') {
    if (item.type === 'Weapon') return has('Stripweapon')
    return slot === 'leftHand' && item.type === 'Armor' && has('Stripshield')
  }
  if (slot === 'armor') return has('Striparmor')
  return slot === 'headTop' && has('Striphelm')
}

/** Id of the made-up piece that stands for the ammunition in use; no real piece has it (theirs are `i1`, `i2` …). */
const AMMO_PIECE_ID = 'ammo'

/** A weapon is a left-hand weapon only when it is held in the left hand alone (status.cpp:3948, 4134). */
function sourceOf(slot: WornSlot, item: Item, pieceId: string, character: Character): BonusSource {
  const leftOnly = slot === 'leftHand' && character.equipment.rightHand !== pieceId
  return leftOnly && item.type === 'Weapon' ? 'leftWeapon' : 'main'
}

export function effectContext(character: Character, state: GameState, data: GameData): EffectContext {
  return { character, data, worn: wornPieces(character, state, data), refine: 0 }
}

/**
 * The piece that fills a place: the one listed there, or one listed elsewhere that also covers it (a two-handed
 * weapon listed under the right hand fills the left hand too). `accessory` means the left one, then the right.
 */
export function pieceIn(worn: readonly WornPiece[], slot: EquipSlot): WornPiece | undefined {
  if (slot === 'accessory') return worn.find((w) => w.slot === 'accessoryLeft' || w.slot === 'accessoryRight')
  return (
    worn.find((w) => w.slot === slot) ??
    worn.find((w) => w.item.slotsWorn.length > 1 && w.item.slotsWorn.includes(slot))
  )
}

/** True when the piece is a weapon that takes both hands. */
export function isTwoHanded(item: Item): boolean {
  return item.slotsWorn.includes('rightHand') && item.slotsWorn.includes('leftHand')
}

/**
 * True when every one of the items is worn, cards counting through the pieces they sit in. An id listed twice
 * needs two copies: one piece or one card never counts for two entries (`pc_checkcombo`, pc.cpp:11836-11910).
 */
export function wearsAll(worn: readonly WornPiece[], itemIds: readonly number[]): boolean {
  const have = new Map<number, number>()
  for (const w of worn) for (const id of [w.item.id, ...w.piece.cards]) have.set(id, (have.get(id) ?? 0) + 1)
  for (const id of itemIds) {
    const left = have.get(id) ?? 0
    if (left === 0) return false
    have.set(id, left - 1)
  }
  return true
}
