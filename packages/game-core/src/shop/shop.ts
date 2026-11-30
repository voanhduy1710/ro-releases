import type { Shop } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { SKILL } from '../skills/ids.ts'
import { buyPrice, sellPrice } from '../skills/merchant.ts'
import type { GameState } from '../state/types.ts'
import { supplyItemIds, supplyPrice } from './supply-shop.ts'

/**
 * NPC shop prices. A shop's price is `ShopItem.price`; selling pays `Item.sell`. Discount and Overcharge count at
 * the highest level any character of the account has (builder's call: there is one purse, so one price).
 */

/**
 * The lowest price these shops or the supply shop (every town has it) list for the item, before Discount; undefined
 * when none of them sells it. Not what is charged: after Discount another offer can be cheaper (`priceAt`).
 */
export function shopPrice(shops: readonly Shop[], itemId: number): number | undefined {
  let lowest = supplyPrice(itemId)
  for (const shop of shops) {
    for (const offer of shop.items) {
      if (offer.itemId === itemId && (lowest === undefined || offer.price < lowest)) lowest = offer.price
    }
  }
  return lowest
}

/** The highest level of a skill among all characters of the account. */
function bestLevel(state: GameState, skillId: number): number {
  let best = 0
  for (const id in state.characters) best = Math.max(best, state.characters[id]?.skills[skillId] ?? 0)
  return best
}

/** RG_COMPULSION (skill_db id 224). */
const COMPULSION_ID = 224

/**
 * A shop price after Discount or Compulsion Discount, whichever takes more off (`pc_modifybuyvalue`,
 * pc.cpp:5689-5703: Compulsion is 5 + 4 per level). Both take a percentage off with the same rounding, so the
 * larger percentage gives the lower price.
 */
function discounted(state: GameState, price: number): number {
  const merchant = buyPrice(price, bestLevel(state, SKILL.MC_DISCOUNT))
  const compulsion = bestLevel(state, COMPULSION_ID)
  if (compulsion <= 0) return merchant
  return Math.min(merchant, Math.max(Math.trunc((price * (100 - (5 + compulsion * 4))) / 100), 1))
}

/** What one of the item costs this account at these shops, after Discount; undefined when none of them sells it. */
export function priceAt(state: GameState, shops: readonly Shop[], itemId: number): number | undefined {
  const supply = supplyPrice(itemId)
  let lowest = supply === undefined ? undefined : discounted(state, supply)
  // ref: src/map/npc.cpp:2875-2876,4251-4258: only a shop with its discount flag uses pc_modifybuyvalue.
  // Compare final prices: the cheapest listed offer can lose to a discountable one.
  for (const shop of shops) {
    for (const offer of shop.items) {
      if (offer.itemId !== itemId) continue
      const price = shop.discount === false ? offer.price : discounted(state, offer.price)
      if (lowest === undefined || price < lowest) lowest = price
    }
  }
  return lowest
}

/** What the `buy` command charges for one of the item: the lowest price of any shop in the game, after Discount. */
export function priceToBuy(state: GameState, data: GameData, itemId: number): number | undefined {
  return priceAt(state, data.shops(), itemId)
}

/** What an NPC pays this account for one of the item, after Overcharge; 0 for an item NPCs do not buy. */
export function priceToSell(state: GameState, data: GameData, itemId: number): number {
  const item = data.item(itemId)
  if (item === undefined || !item.trade.canSell) return 0
  return sellPrice(item.sell, bestLevel(state, SKILL.MC_OVERCHARGE))
}

const onSale = new WeakMap<GameData, readonly number[]>()

/** Every item some shop or the supply shop sells, by item id in rising order: what the `buy` command accepts. */
export function itemsOnSale(data: GameData): readonly number[] {
  let ids = onSale.get(data)
  if (ids === undefined) {
    ids = [...new Set([...data.shops().flatMap((shop) => shop.items.map((offer) => offer.itemId)), ...supplyItemIds()])].sort((a, b) => a - b)
    onSale.set(data, ids)
  }
  return ids
}
