import type { Shop } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { tuning } from '../tuning.ts'
import { townShops } from '../world/town.ts'

/**
 * The supply shop (stage 5 Task 15, builder's call): the catalysts of `tuning.supplyShop`, sold beside every Tool
 * Dealer. It is not an NPC of the reference, so it stands on no map; it counts as one more shop of every town whose
 * shops sell the staple item (`tuning.townStapleItemId`), and of the `buy` command, which buys from anywhere.
 */
export const SUPPLY_SHOP: Shop = {
  id: 'supply-shop',
  name: 'Supply shop',
  map: '',
  x: 0,
  y: 0,
  items: tuning.supplyShop.map((line) => ({ itemId: line.itemId, price: line.price }))
}

const known = new WeakMap<GameData, Map<string, readonly Shop[]>>()

/** The shops a party restocks from in this town: `townShops`, plus the supply shop when the town has a Tool Dealer. */
export function restockShops(data: GameData, town: string): readonly Shop[] {
  let perData = known.get(data)
  if (perData === undefined) known.set(data, (perData = new Map()))
  let shops = perData.get(town)
  if (shops === undefined) {
    const own = townShops(data, town)
    const dealer = own.some((shop) => shop.items.some((offer) => offer.itemId === tuning.townStapleItemId))
    shops = dealer ? [...own, SUPPLY_SHOP] : own
    perData.set(town, shops)
  }
  return shops
}
