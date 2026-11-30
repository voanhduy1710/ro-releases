import { tuning } from '../tuning.ts'

/**
 * The supply shop (stage 5 Task 15, builder's call): items no imported shop sells, offered by every town's tool
 * dealer at the prices of `tuning.supplyShop`. It is one more source in `priceAt` and `shopPrice`, so `buy` and
 * automatic restock both see it.
 */
const prices = new Map<number, number>(tuning.supplyShop.map((offer) => [offer.itemId, offer.price]))

/** What the supply shop asks for an item before Discount; undefined when it does not sell it. */
export function supplyPrice(itemId: number): number | undefined {
  return prices.get(itemId)
}

/** The ids the supply shop sells. */
export function supplyItemIds(): readonly number[] {
  return tuning.supplyShop.map((offer) => offer.itemId)
}
