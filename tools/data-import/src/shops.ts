import type { Item, Shop, ShopItem } from '@ro-idle/game-data'
import { displayName, parsePosition, uniqueName, type NpcEntry } from './npc-script.ts'
import type { Report } from './report.ts'

/**
 * Zeny shops: `<position> TAB shop TAB <name> TAB <sprite>[,<discount yes/no>],<item>:<price>,...`
 * A price of -1 means the item's own buy price. Shops without a position are stock lists that other NPCs open;
 * they are only kept as the source of `duplicate(...)` shops. Cash, point, item and market shops are not zeny
 * shops and are counted in the report, not imported.
 */
export function importShops(entries: NpcEntry[], report: Report, items: Item[]): Shop[] {
  const byId = new Map(items.map((i) => [i.id, i]))
  const byName = new Map(items.map((i) => [i.aegisName.toLowerCase(), i]))
  const stock = new Map<string, { items: ShopItem[]; discount: boolean }>()
  const shops: Shop[] = []
  let otherShops = 0

  const place = (entry: NpcEntry, list: ShopItem[], discount: boolean): void => {
    const at = parsePosition(entry)
    if (at === null) return
    shops.push({ id: uniqueName(entry.name), name: displayName(entry.name), map: at.map, x: at.x, y: at.y, items: list, discount })
  }

  for (const entry of entries) {
    if (['cashshop', 'itemshop', 'pointshop', 'marketshop'].includes(entry.type)) otherShops++
    if (entry.type !== 'shop') continue
    const list: ShopItem[] = []
    // ref: src/map/npc.cpp:4092-4098: omitted flag (first item:price) or yes enables Discount; no disables it.
    const discount = entry.parameters.split(',')[1]?.trim().toLowerCase() !== 'no'
    for (const part of entry.parameters.split(',').slice(1)) {
      const [rawItem = '', rawPrice] = part.split(':').map((p) => p.trim())
      // The optional discount switch sits where the first item would be.
      if (rawPrice === undefined && /^(yes|no)$/i.test(rawItem)) continue
      const item = /^\d+$/.test(rawItem) ? byId.get(Number(rawItem)) : byName.get(rawItem.toLowerCase())
      const price = Number(rawPrice)
      if (item === undefined || !Number.isFinite(price)) {
        report.warn('shop-unknown-item', entry.file, uniqueName(entry.name), `line ${entry.line}: ${part}`)
        continue
      }
      list.push({ itemId: item.id, price: price < 0 ? item.buy : price })
    }
    stock.set(uniqueName(entry.name), { items: list, discount })
    place(entry, list, discount)
  }

  for (const entry of entries) {
    if (entry.type !== 'duplicate') continue
    const list = stock.get(entry.option)
    if (list !== undefined) place(entry, list.items, list.discount)
  }

  report.figure('shopsNotSellingForZeny', otherShops)
  return shops
}
