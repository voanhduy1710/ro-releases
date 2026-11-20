import type { Shop } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { computeDerived } from '../derive/derived.ts'
import { changeStack, putCharacter, takeZeny } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { priceAt } from '../shop/shop.ts'
import type { CharacterId, Party } from '../state/types.ts'
import { tuning } from '../tuning.ts'

/** What one character got of one item on a restock. */
export type RestockLine = { characterId: CharacterId; itemId: number; fromStorage: number; fromShop: number }

export type RestockResult = {
  lines: RestockLine[]
  zenySpent: number
  /** Items a restock list asks for of which the character still carries none. */
  missing: { characterId: CharacterId; itemId: number }[]
}

/**
 * Tops up what every living member carries to the amounts of its restock list (design 6.6), member by member and
 * rule by rule: first out of the shared storage, the rest bought from `shops` at their price while the zeny
 * lasts. Nobody is loaded past `tuning.restockMaxWeightPercent` of its weight limit. Nothing is taken away from
 * a character that carries more than its list says.
 */
export function restockParty(draft: Draft, data: GameData, party: Party, shops: readonly Shop[]): RestockResult {
  const result: RestockResult = { lines: [], zenySpent: 0, missing: [] }
  for (const id of party.members) {
    const character = draft.state.characters[id]
    if (character === undefined || character.hp <= 0 || character.restock.length === 0) continue
    const derived = computeDerived(character, draft.state, data)
    let room = Math.floor((derived.weightLimit * tuning.restockMaxWeightPercent) / 100) - derived.weightCarried
    const carried = { ...character.carried }
    let changed = false

    for (const rule of character.restock) {
      const item = data.item(rule.itemId)
      const have = carried[rule.itemId] ?? 0
      const wanted = rule.amount - have
      if (wanted <= 0) continue
      const fits = item === undefined ? 0 : item.weight <= 0 ? wanted : Math.max(0, Math.floor(room / item.weight))
      const take = Math.min(wanted, fits)

      const fromStorage = Math.min(take, draft.state.account.storage.stacks[rule.itemId] ?? 0)
      const price = priceAt(draft.state, shops, rule.itemId)
      const fromShop = price === undefined ? 0 : Math.min(take - fromStorage, Math.floor(draft.state.account.zeny / price))
      if (fromStorage > 0) changeStack(draft, rule.itemId, -fromStorage)
      if (fromShop > 0 && price !== undefined) {
        takeZeny(draft, fromShop * price)
        result.zenySpent += fromShop * price
      }

      const got = fromStorage + fromShop
      if (got > 0) {
        carried[rule.itemId] = have + got
        room -= got * (item?.weight ?? 0)
        changed = true
        result.lines.push({ characterId: id, itemId: rule.itemId, fromStorage, fromShop })
      } else if (have <= 0) {
        result.missing.push({ characterId: id, itemId: rule.itemId })
      }
    }
    if (changed) putCharacter(draft, { ...character, carried })
  }
  return result
}
