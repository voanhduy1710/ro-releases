/**
 * Item groups (`item-groups.json`, from `db/pre-re/item_group_db.yml`): the lists boxes, bags and albums roll.
 * Opening a box rolls every sub-group of its group once (`ItemGroupDatabase::pc_get_itemgroup`, itemdb.cpp:3122).
 */

/**
 * How a sub-group gives items. `Random`: one entry, picked with chance rate / total of the rates. `All`: every
 * entry. `SharedPool`: like `Random`, but each pick takes one of that entry's positions away until the pool is
 * used up (the reference keeps that count on the server); no sub-group of the reference uses it, the game rolls it
 * as `Random`.
 */
export type ItemGroupAlgorithm = 'Random' | 'All' | 'SharedPool'

export type ItemGroupEntry = {
  itemId: number
  /** Weight of the entry in a `Random` / `SharedPool` sub-group; 0 for every entry of an `All` sub-group. */
  rate: number
  /** How many of the item one pick gives. */
  amount: number
}

export type ItemGroupSub = {
  /** The reference's sub-group number. */
  id: number
  algorithm: ItemGroupAlgorithm
  entries: ItemGroupEntry[]
}

export type ItemGroup = {
  /** The reference's name without `IG_`, for example `BLUEBOX`; it is what `openGroup` effects name. */
  name: string
  /** In the order of their numbers. */
  subGroups: ItemGroupSub[]
}
