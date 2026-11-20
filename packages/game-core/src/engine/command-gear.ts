import type { Item } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { canWear } from '../equipment/wear.ts'
import { WORN_ORDER } from '../equipment/worn.ts'
import type { Character, GameState, WornSlot } from '../state/types.ts'
import type { Command, CommandResult } from './command-types.ts'
import { characterOf, invalid, putChangedCharacter, refuse, ruleRefusal, unknownCharacter } from './command-kit.ts'
import { openDraft } from './draft.ts'

type Equip = Extract<Command, { kind: 'equip' }>
type Unequip = Extract<Command, { kind: 'unequip' }>

const isWornSlot = (value: unknown): value is WornSlot => WORN_ORDER.includes(value as WornSlot)

/** Where an item goes when the command names no place: its first place; for an accessory, the free side. */
function ownSlot(character: Character, item: Item): WornSlot | undefined {
  const first = item.slotsWorn[0]
  if (first !== 'accessory') return first
  return character.equipment.accessoryLeft !== undefined && character.equipment.accessoryRight === undefined
    ? 'accessoryRight'
    : 'accessoryLeft'
}

/** The places a worn item fills: all of its own when it has several (a two-handed weapon), else where it is. */
function placesFilled(item: Item | undefined, wornAt: WornSlot): readonly string[] {
  return item !== undefined && item.slotsWorn.length > 1 ? item.slotsWorn : [wornAt]
}

export function equip(state: GameState, data: GameData, command: Equip): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  if (command.slot !== undefined && !isWornSlot(command.slot)) return invalid(state, 'slot', 'There is no such place to wear things.')

  const pieceId = command.pieceId
  const piece = typeof pieceId === 'string' && Object.hasOwn(state.account.storage.pieces, pieceId) ? state.account.storage.pieces[pieceId] : undefined
  if (piece === undefined) {
    return refuse(state, { kind: 'notInStorage', pieceId: String(pieceId), message: `Piece ${String(pieceId)} is not in the storage.` })
  }
  const item = data.item(piece.itemId)
  if (item === undefined) return refuse(state, { kind: 'unknownItem', itemId: piece.itemId, message: `There is no item ${piece.itemId}.` })

  for (const other of Object.values(state.characters)) {
    if (other.id !== character.id && Object.values(other.equipment).includes(piece.id)) {
      return refuse(state, {
        kind: 'wornByOther',
        pieceId: piece.id,
        characterId: other.id,
        message: `${other.name} is wearing that ${item.name}.`
      })
    }
  }

  const slot = command.slot ?? ownSlot(character, item)
  if (slot === undefined) return ruleRefusal(state, { kind: 'notEquipment', message: `${item.name} cannot be worn.` })
  const refusal = canWear(character, item, slot, state, data)
  if (refusal !== null) return ruleRefusal(state, refusal)

  // Off comes the piece itself if it was worn elsewhere, and everything sharing a place with where it goes now.
  const filled = placesFilled(item, slot)
  const equipment: Character['equipment'] = {}
  for (const wornAt of WORN_ORDER) {
    const wornId = character.equipment[wornAt]
    if (wornId === undefined || wornId === piece.id) continue
    const wornItem = data.item(state.account.storage.pieces[wornId]?.itemId ?? -1)
    if (!placesFilled(wornItem, wornAt).some((place) => filled.includes(place))) equipment[wornAt] = wornId
  }
  equipment[slot] = piece.id

  const draft = openDraft(state)
  putChangedCharacter(draft, data, { ...character, equipment })
  return { state: draft.state, error: null }
}

export function unequip(state: GameState, data: GameData, command: Unequip): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  if (!isWornSlot(command.slot) || character.equipment[command.slot] === undefined) {
    return refuse(state, { kind: 'nothingWorn', slot: String(command.slot), message: 'Nothing is worn there.' })
  }
  const equipment = { ...character.equipment }
  delete equipment[command.slot]

  const draft = openDraft(state)
  putChangedCharacter(draft, data, { ...character, equipment })
  return { state: draft.state, error: null }
}
