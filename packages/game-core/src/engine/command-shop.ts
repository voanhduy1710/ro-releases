import type { Item } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { priceToBuy, priceToSell } from '../shop/shop.ts'
import type { GameState, RestockRule } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { characterOf, invalid, isWhole, refuse, ruleRefusal, unknownCharacter } from './command-kit.ts'
import { retryRestock } from './command-party.ts'
import type { Command, CommandResult } from './command-types.ts'
import { changeStack, giveZeny, openDraft, putCharacter, removePiece, storeItem, takeZeny } from './draft.ts'

/** The commands about NPC shops and restocking. */

type Of<K extends Command['kind']> = Extract<Command, { kind: K }>

const isEquipment = (item: Item): boolean => item.type === 'Weapon' || item.type === 'Armor'

const unknownItem = (state: GameState, itemId: unknown): CommandResult =>
  refuse(state, { kind: 'unknownItem', itemId: Number(itemId), message: `There is no item ${String(itemId)}.` })

/** The item a command names by id, or undefined. */
function itemOf(data: GameData, itemId: unknown): Item | undefined {
  return isWhole(itemId, 0, Number.MAX_SAFE_INTEGER) ? data.item(itemId) : undefined
}

/**
 * Replaces a character's restock list. Each line names a plain item that can be carried and an amount; an item
 * may be listed once. A party of this character that waits in town over a failed restock tries again.
 */
export function setRestock(state: GameState, data: GameData, command: Of<'setRestock'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  if (!Array.isArray(command.rules) || command.rules.length > tuning.maxRestockRules) {
    return invalid(state, 'rules', `A restock list has at most ${tuning.maxRestockRules} lines.`)
  }
  const rules: RestockRule[] = []
  for (const rule of command.rules) {
    const item = typeof rule === 'object' && rule !== null ? itemOf(data, rule.itemId) : undefined
    if (item === undefined || isEquipment(item) || item.type === 'Ammo') return invalid(state, 'rules', 'Every line names a plain item that can be carried.')
    if (!isWhole(rule.amount, 0, tuning.maxItemAmount)) return invalid(state, 'rules', `An amount is 0 to ${tuning.maxItemAmount}.`)
    if (rules.some((other) => other.itemId === item.id)) return invalid(state, 'rules', `${item.name} is listed twice.`)
    rules.push({ itemId: item.id, amount: rule.amount })
  }

  const draft = openDraft(state)
  putCharacter(draft, { ...character, restock: rules })
  retryRestock(draft, character.partyId)
  return { state: draft.state, error: null }
}

/** Buys from the cheapest NPC shop into the shared storage; parties waiting over a failed restock try again. */
export function buy(state: GameState, data: GameData, command: Of<'buy'>): CommandResult {
  const item = itemOf(data, command.itemId)
  if (item === undefined) return unknownItem(state, command.itemId)
  const most = isEquipment(item) ? tuning.maxPiecesBought : tuning.maxItemAmount
  if (!isWhole(command.amount, 1, most)) return invalid(state, 'amount', `The amount must be 1 to ${most}.`)
  const price = priceToBuy(state, data, item.id)
  if (price === undefined) return refuse(state, { kind: 'notSold', itemId: item.id, message: `No shop sells ${item.name}.` })
  const need = price * command.amount
  const have = state.account.zeny
  if (need > have) {
    return refuse(state, { kind: 'notEnoughZeny', need, have, message: `${command.amount} ${item.name} cost ${need} zeny; the purse holds ${have}.` })
  }

  const draft = openDraft(state)
  takeZeny(draft, need)
  storeItem(draft, data, item.id, command.amount)
  retryRestock(draft)
  return { state: draft.state, error: null }
}

/** Sells a number of a plain item, or one piece of equipment nobody wears, out of the shared storage. */
export function sell(state: GameState, data: GameData, command: Of<'sell'>): CommandResult {
  const storage = state.account.storage
  if ('pieceId' in command) {
    const pieceId = command.pieceId
    const piece = typeof pieceId === 'string' && Object.hasOwn(storage.pieces, pieceId) ? storage.pieces[pieceId] : undefined
    if (piece === undefined) {
      return refuse(state, { kind: 'notInStorage', pieceId: String(pieceId), message: `Piece ${String(pieceId)} is not in the storage.` })
    }
    const item = data.item(piece.itemId)
    if (item === undefined) return unknownItem(state, piece.itemId)
    const wearer = Object.values(state.characters).find((character) => Object.values(character.equipment).includes(piece.id))
    if (wearer !== undefined) {
      return refuse(state, { kind: 'pieceWorn', pieceId: piece.id, characterId: wearer.id, message: `${wearer.name} is wearing that ${item.name}.` })
    }
    if (!item.trade.canSell) return ruleRefusal(state, { kind: 'cannotSell', message: `No NPC buys ${item.name}.` })
    const draft = openDraft(state)
    removePiece(draft, piece.id)
    giveZeny(draft, priceToSell(state, data, item.id))
    return { state: draft.state, error: null }
  }

  const item = itemOf(data, command.itemId)
  if (item === undefined) return unknownItem(state, command.itemId)
  if (!isWhole(command.amount, 1, Number.MAX_SAFE_INTEGER)) return invalid(state, 'amount', 'The amount must be 1 or more.')
  const stored = Object.hasOwn(storage.stacks, item.id) ? (storage.stacks[item.id] ?? 0) : 0
  if (command.amount > stored) {
    return refuse(state, { kind: 'notEnoughInStorage', itemId: item.id, have: stored, message: `The storage holds only ${stored} ${item.name}.` })
  }
  if (!item.trade.canSell) return ruleRefusal(state, { kind: 'cannotSell', message: `No NPC buys ${item.name}.` })
  const draft = openDraft(state)
  changeStack(draft, item.id, -command.amount)
  giveZeny(draft, priceToSell(state, data, item.id) * command.amount)
  return { state: draft.state, error: null }
}

/**
 * Sells many stacks and pieces in one go, all or nothing (`sellMany`). Each line passes the same checks as `sell`;
 * a refined or carded piece also needs `refinedOrCarded`. The zeny is the sum of what each `sell` would pay.
 */
export function sellMany(state: GameState, data: GameData, command: Of<'sellMany'>): CommandResult {
  const { stacks, pieceIds } = command
  if (!Array.isArray(stacks) || !Array.isArray(pieceIds)) return invalid(state, 'stacks', 'A sale lists stacks and pieces.')
  if (stacks.length + pieceIds.length === 0) return invalid(state, 'stacks', 'Nothing to sell.')
  if (stacks.length + pieceIds.length > tuning.maxSellManyLines) return invalid(state, 'stacks', `One sale has at most ${tuning.maxSellManyLines} lines.`)
  const storage = state.account.storage
  let zeny = 0
  const seenItems = new Set<number>()
  for (const line of stacks) {
    const item = typeof line === 'object' && line !== null ? itemOf(data, line.itemId) : undefined
    if (item === undefined) return unknownItem(state, typeof line === 'object' && line !== null ? line.itemId : line)
    if (seenItems.has(item.id)) return invalid(state, 'stacks', `${item.name} is listed twice.`)
    seenItems.add(item.id)
    if (!isWhole(line.amount, 1, Number.MAX_SAFE_INTEGER)) return invalid(state, 'amount', 'The amount must be 1 or more.')
    const stored = Object.hasOwn(storage.stacks, item.id) ? (storage.stacks[item.id] ?? 0) : 0
    if (line.amount > stored) {
      return refuse(state, { kind: 'notEnoughInStorage', itemId: item.id, have: stored, message: `The storage holds only ${stored} ${item.name}.` })
    }
    if (!item.trade.canSell) return ruleRefusal(state, { kind: 'cannotSell', message: `No NPC buys ${item.name}.` })
    zeny += priceToSell(state, data, item.id) * line.amount
  }
  const worn = new Map<string, { id: string; name: string }>()
  for (const character of Object.values(state.characters)) {
    for (const pieceId of Object.values(character.equipment)) if (pieceId !== undefined) worn.set(pieceId, character)
  }
  const seenPieces = new Set<string>()
  for (const pieceId of pieceIds) {
    const piece = typeof pieceId === 'string' && Object.hasOwn(storage.pieces, pieceId) ? storage.pieces[pieceId] : undefined
    if (piece === undefined) {
      return refuse(state, { kind: 'notInStorage', pieceId: String(pieceId), message: `Piece ${String(pieceId)} is not in the storage.` })
    }
    if (seenPieces.has(piece.id)) return invalid(state, 'pieceIds', `Piece ${piece.id} is listed twice.`)
    seenPieces.add(piece.id)
    const item = data.item(piece.itemId)
    if (item === undefined) return unknownItem(state, piece.itemId)
    const wearer = worn.get(piece.id)
    if (wearer !== undefined) {
      return refuse(state, { kind: 'pieceWorn', pieceId: piece.id, characterId: wearer.id, message: `${wearer.name} is wearing that ${item.name}.` })
    }
    if ((piece.refine > 0 || piece.cards.length > 0) && command.refinedOrCarded !== true) {
      return invalid(state, 'pieceIds', `The ${piece.refine > 0 ? `+${piece.refine} ` : ''}${item.name} is refined or carded: tick "Sell refined and carded gear too" first.`)
    }
    if (!item.trade.canSell) return ruleRefusal(state, { kind: 'cannotSell', message: `No NPC buys ${item.name}.` })
    zeny += priceToSell(state, data, item.id)
  }

  const draft = openDraft(state)
  for (const line of stacks) changeStack(draft, line.itemId, -line.amount)
  for (const pieceId of pieceIds) removePiece(draft, pieceId)
  giveZeny(draft, zeny)
  return { state: draft.state, error: null }
}

/** Debug only: zeny into the purse. */
export function debugGiveZeny(state: GameState, command: Of<'debugGiveZeny'>): CommandResult {
  if (!state.settings.debug) return refuse(state, { kind: 'debugOff', message: 'Debug commands are switched off.' })
  if (!isWhole(command.amount, 1, tuning.maxDebugZenyGrant)) return invalid(state, 'amount', `The amount must be 1 to ${tuning.maxDebugZenyGrant}.`)
  const draft = openDraft(state)
  giveZeny(draft, command.amount)
  return { state: draft.state, error: null }
}
