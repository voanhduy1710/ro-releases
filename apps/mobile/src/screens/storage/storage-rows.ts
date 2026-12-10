import {
  EMBRYO_ITEM_ID,
  homunculusRow,
  jobChangeRows,
  ruleSupplies,
  ROUGH_ORE,
  priceToBuy,
  priceToSell,
  itemsOnSale,
  SKILL,
  type EquipmentPiece,
  type GameData,
  type GameState,
  type StorageQuery,
  type StorageRow as CoreStorageRow
} from '@ro-idle/game-core'
import { gameDataFiles } from '@ro-idle/game-data/bundle'
import { type Item, type ItemType } from '@ro-idle/game-data'
import type { FeedEntry } from '../../store/feed.ts'
import { checklist } from '../character/job-change-view.ts'

/** The filter tabs above the list. */
export type StorageFilter = 'recent' | 'all' | 'usable' | 'equipment' | 'cards' | 'etc' | 'ammo' | 'pets' | 'premium' | 'weapon' | 'armor'
export const FILTERS: readonly { key: StorageFilter; label: string }[] = [
  { key: 'usable', label: 'Usable' }, { key: 'equipment', label: 'Equipment' },
  { key: 'ammo', label: 'Ammo' }, { key: 'pets', label: 'Pets' },
  { key: 'etc', label: 'Misc' }, { key: 'premium', label: 'Premium' }
]
export const INVENTORY_FILTERS: readonly { key: StorageFilter; label: string }[] = [
  { key: 'usable', label: 'Usable' }, { key: 'weapon', label: 'Weapon' },
  { key: 'armor', label: 'Armor' }, { key: 'cards', label: 'Card' },
  { key: 'premium', label: 'Premium' }, { key: 'etc', label: 'Misc' }
]
// rAthena db/pre-re/pet_db.yml:26,59 and item_db_usable.yml taming scripts.
const tameItems = new Set(gameDataFiles['pets.json'].flatMap((pet) => pet.tameItemId === null ? [] : [pet.tameItemId]))

/** What the list can be ordered by. Amount and sell value put the biggest first; the others run A to Z. */
export type StorageSort = 'name' | 'amount' | 'value' | 'type'

export const SORTS: readonly { key: StorageSort; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'amount', label: 'Amount' },
  { key: 'value', label: 'Sell value' },
  { key: 'type', label: 'Type' }
]

/** The sort after this one, for the button that cycles through them. */
export function nextSort(sort: StorageSort): StorageSort {
  const at = SORTS.findIndex((entry) => entry.key === sort)
  return (SORTS[(at + 1) % SORTS.length] ?? SORTS[0])!.key
}

/** One line of the list: a stack of plain items, or one piece of equipment. The key is stable while the row exists. */
export interface StorageRow {
  key: string
  itemId: number
  /** Set for a piece of equipment. */
  pieceId?: string
  /** "+4 Blade [3]". */
  name: string
  /** The plain name, for sorting and searching. */
  baseName: string
  amount: number
  refine: number
  cards: string[]
  type: ItemType
  filter: Exclude<StorageFilter, 'all' | 'recent'>
  /** What an NPC pays for one (0 when they do not buy it). */
  sellEach: number
  /** Worn by a character: it cannot be sold. */
  worn: boolean
  subtitle: string
}

/** Which filter tab an item belongs under. */
export function filterOf(type: ItemType | 'ShadowGear'): Exclude<StorageFilter, 'all' | 'recent'> {
  // rAthena db/pre-re/item_db.yml:28; item_db_usable.yml:95,879,1057,9491;
  // item_db_equip.yml:95,14406,36492,36778; item_db_etc.yml:2096,2544.
  switch (type) {
    case 'Healing': case 'Usable': case 'DelayConsume': return 'usable'
    case 'Cash': return 'premium'
    case 'Weapon': case 'Armor': case 'ShadowGear': return 'equipment'
    case 'Ammo': return 'ammo'
    case 'PetEgg': case 'PetArmor': return 'pets'
    default: return 'etc'
  }
}
export function itemFilter(item: Item): Exclude<StorageFilter, 'all' | 'recent'> {
  return tameItems.has(item.id) || item.effects.some((effect) => effect.kind === 'tamePet') ? 'pets' : filterOf(item.type)
}
export function matchesFilter(item: Item, filter: StorageFilter, inventory = false): boolean {
  if (filter === 'all' || filter === 'recent') return true
  if (filter === 'cards') return item.type === 'Card'
  if (filter === 'weapon') return item.type === 'Weapon'
  if (filter === 'armor') return item.type === 'Armor'
  const kind = itemFilter(item)
  if (inventory && filter === 'etc') return !['Healing', 'Usable', 'DelayConsume', 'Weapon', 'Armor', 'Cash', 'Card'].includes(item.type)
  if (inventory && filter === 'premium') return item.type === 'Cash'
  if (inventory && filter === 'usable') return ['Healing', 'Usable', 'DelayConsume'].includes(item.type)
  return kind === filter
}

/** "Knife [3]": the name with its card slots, as the client writes it. */
function withSlots(item: Item): string {
  return item.slots > 0 ? `${item.name} [${item.slots}]` : item.name
}

/** Money as every Storage screen and sale writes it: "1,240 z". */
export function zeny(amount: number): string {
  return `${amount.toLocaleString('en-US')} z`
}

/** The ids of every piece some character wears, in order. The screen watches this as one string to know when to redo the rows. */
export function wornPieceIds(state: GameState): string[] {
  const ids: string[] = []
  for (const character of Object.values(state.characters)) {
    for (const pieceId of Object.values(character.equipment)) if (pieceId !== undefined) ids.push(pieceId)
  }
  return ids.sort()
}

/** The row of one stack, or null for an item the data does not know or an empty stack. */
function stackRow(state: GameState, data: GameData, itemId: number, amount: number): StorageRow | null {
  const item = data.item(itemId)
  if (item === undefined || amount <= 0) return null
  const sellEach = priceToSell(state, data, item.id)
  return {
    key: `s:${item.id}`,
    itemId: item.id,
    name: item.name,
    baseName: item.name,
    amount,
    refine: 0,
    cards: [],
    type: item.type,
    filter: itemFilter(item),
    sellEach,
    worn: false,
    subtitle: `${sellEach > 0 ? `${zeny(sellEach)} each` : 'cannot be sold'} · weight ${item.weight / 10}`
  }
}

/** The row of one piece, or null for an item the data does not know. */
function pieceRow(state: GameState, data: GameData, piece: EquipmentPiece, isWorn: boolean): StorageRow | null {
  const item = data.item(piece.itemId)
  if (item === undefined) return null
  const cards = piece.cards.map((cardId) => data.item(cardId)?.name ?? `card ${cardId}`)
  const sellEach = priceToSell(state, data, item.id)
  return {
    key: `p:${piece.id}`,
    itemId: item.id,
    pieceId: piece.id,
    name: `${piece.refine > 0 ? `+${piece.refine} ` : ''}${withSlots(item)}`,
    baseName: item.name,
    amount: 1,
    refine: piece.refine,
    cards,
    type: item.type,
    filter: itemFilter(item),
    sellEach,
    worn: isWorn,
    subtitle: [isWorn ? 'worn' : null, cards.length > 0 ? cards.join(', ') : null, `${zeny(sellEach)}`].filter((part) => part !== null).join(' · ')
  }
}

/** Every stack and every piece in the shared storage, unfiltered, in a fixed order (by id), so keys and rows are stable. */
export function allRows(state: GameState, data: GameData): StorageRow[] {
  const rows: StorageRow[] = []
  for (const [id, amount] of Object.entries(state.account.storage.stacks)) {
    const row = stackRow(state, data, Number(id), amount)
    if (row !== null) rows.push(row)
  }
  const worn = new Set(wornPieceIds(state))
  for (const piece of Object.values(state.account.storage.pieces)) {
    const row = pieceRow(state, data, piece, worn.has(piece.id))
    if (row !== null) rows.push(row)
  }
  return rows
}

/** Every stack in the shared storage (no pieces), by id: what "Sell loot" looks at, cheap even with 50,000 pieces. */
export function stackRows(state: GameState, data: GameData): StorageRow[] {
  const rows: StorageRow[] = []
  for (const [id, amount] of Object.entries(state.account.storage.stacks)) {
    const row = stackRow(state, data, Number(id), amount)
    if (row !== null) rows.push(row)
  }
  return rows
}

/** The item types under each filter tab, for `queryStorage`. */
const TYPES_OF: Record<Exclude<StorageFilter, 'all' | 'recent'>, ItemType[] | null> = {
  usable: ['Healing', 'Usable', 'DelayConsume'], equipment: ['Weapon', 'Armor'],
  weapon: ['Weapon'], armor: ['Armor'], cards: ['Card'], etc: ['Etc', 'Card'],
  ammo: ['Ammo'], pets: null, premium: ['Cash']
}

/** Sorts whose own direction puts the biggest first. */
const BIGGEST_FIRST: ReadonlySet<StorageSort> = new Set(['amount', 'value'])

/**
 * The screen's filter tab, sort and search as a game-core `queryStorage` question. In the search, "+4" keeps pieces
 * refined to +4 and "[3]" pieces with three card slots, as the rows write them; the other words search names.
 */
export function queryOf({ filter, sort, query, reversed = false }: StorageView): StorageQuery {
  let refine: number | null = null
  let slots: number | null = null
  const words: string[] = []
  for (const word of query.trim().split(/\s+/)) {
    const plus = /^\+(\d+)$/.exec(word)
    const slotted = /^\[(\d+)\]$/.exec(word)
    if (plus !== null) refine = Number(plus[1])
    else if (slotted !== null) slots = Number(slotted[1])
    else if (word !== '') words.push(word)
  }
  return {
    text: words.join(' '),
    types: filter === 'all' || filter === 'recent' ? null : TYPES_OF[filter],
    slot: null,
    onlyUnique: false,
    sort,
    descending: BIGGEST_FIRST.has(sort) !== reversed,
    refine,
    slots
  }
}

/**
 * The screen's rows for some `queryStorage` results (usually one page of them), in their order. Prices and the
 * names with refine and cards are worked out here, so only the rows shown cost anything. Amounts and pieces are read
 * from `state` as it is now (the results may be up to a second old): a stack sold out or a piece gone has no row.
 */
export function rowsOf(results: readonly CoreStorageRow[], state: GameState, data: GameData): StorageRow[] {
  const { stacks, pieces } = state.account.storage
  const rows: StorageRow[] = []
  for (const result of results) {
    let row: StorageRow | null = null
    if (result.kind === 'stack') row = stackRow(state, data, result.itemId, stacks[result.itemId] ?? 0)
    else {
      const piece = pieces[result.piece.id]
      if (piece !== undefined) row = pieceRow(state, data, piece, result.wornBy !== null)
    }
    if (row !== null) rows.push(row)
  }
  return rows
}

/**
 * Which of `results` are still there, as one short string ("1" kept, "0" gone, per row). The screen watches it for
 * the rows on show, so a sold-out stack leaves the list at once while other changes wait for the next refresh.
 */
export function presenceOf(results: readonly CoreStorageRow[], storage: GameState['account']['storage']): string {
  let marks = ''
  for (const result of results) marks += (result.kind === 'stack' ? (storage.stacks[result.itemId] ?? 0) > 0 : storage.pieces[result.piece.id] !== undefined) ? '1' : '0'
  return marks
}

/** The best Discount and Overcharge levels of the account, as one string: the only part of the skills prices read. */
export function priceLevels(state: GameState): string {
  let discount = 0
  let overcharge = 0
  for (const id in state.characters) {
    const skills = state.characters[id]?.skills
    if (skills === undefined) continue
    discount = Math.max(discount, skills[SKILL.MC_DISCOUNT] ?? 0)
    overcharge = Math.max(overcharge, skills[SKILL.MC_OVERCHARGE] ?? 0)
  }
  return `${discount}/${overcharge}`
}

/** One row by its key ("s:909", "p:i12"), as the state has it now; null once it is sold or gone. */
export function rowByKey(state: GameState, data: GameData, key: string): StorageRow | null {
  return rowByKeyWith(state, data, key, key.startsWith('p:') ? new Set(wornPieceIds(state)) : EMPTY_WORN)
}

const EMPTY_WORN: ReadonlySet<string> = new Set()

/**
 * `rowByKey` with the worn piece ids (`wornPieceIds`) already in a set: for many keys at once, so the worn ids are
 * gathered and sorted once, not once per piece.
 */
export function rowByKeyWith(state: GameState, data: GameData, key: string, worn: ReadonlySet<string>): StorageRow | null {
  const id = key.slice(2)
  if (key.startsWith('s:')) return stackRow(state, data, Number(id), state.account.storage.stacks[Number(id)] ?? 0)
  if (!key.startsWith('p:')) return null
  const piece = state.account.storage.pieces[id]
  return piece === undefined ? null : pieceRow(state, data, piece, worn.has(id))
}

/** Every character's id and name as one string (id \u0001 name, joined by \u0002): what the Move list reads, unchanged by a combat tick. */
export function namesKey(state: GameState): string {
  return Object.values(state.characters).map((character) => `${character.id}\u0001${character.name}`).join('\u0002')
}

/** `namesKey` read back, in its order. */
export function parseNames(key: string): { id: string; name: string }[] {
  if (key === '') return []
  return key.split('\u0002').map((entry) => {
    const at = entry.indexOf('\u0001')
    return { id: entry.slice(0, at), name: entry.slice(at + 1) }
  })
}

const byName = (a: StorageRow, b: StorageRow): number => a.baseName.localeCompare(b.baseName) || b.refine - a.refine || a.key.localeCompare(b.key)

const compare: Record<StorageSort, (a: StorageRow, b: StorageRow) => number> = {
  name: byName,
  amount: (a, b) => b.amount - a.amount || byName(a, b),
  value: (a, b) => b.sellEach - a.sellEach || byName(a, b),
  type: (a, b) => a.type.localeCompare(b.type) || byName(a, b)
}

export interface StorageView {
  filter: StorageFilter
  sort: StorageSort
  query: string
  /** Turns the sort round (stage 4 Task 8's filter bar); left out: the sort's own direction. */
  reversed?: boolean
}

/** The rows of the Items tab: filtered by tab, narrowed by the search text (name or card name), and sorted. */
export function storageRows(rows: readonly StorageRow[], { filter, sort, query, reversed = false }: StorageView): StorageRow[] {
  const needle = query.trim().toLowerCase()
  const order = compare[sort]
  return rows
    .filter((row) => filter === 'all' || filter === 'recent' || (filter === 'cards' ? row.type === 'Card' : row.filter === filter))
    .filter((row) => needle === '' || row.name.toLowerCase().includes(needle) || row.cards.some((card) => card.toLowerCase().includes(needle)))
    .sort(reversed ? (a, b) => order(b, a) : order)
}

/** One line of the Shop tab. */
export interface ShopRow {
  key: string
  itemId: number
  name: string
  type: ItemType
  filter: Exclude<StorageFilter, 'all' | 'recent'>
  price: number
  subtitle: string
}

/** Everything some shop sells, with this account's price, filtered, searched and sorted by name. */
export function shopRows(state: GameState, data: GameData, { filter, query }: Pick<StorageView, 'filter' | 'query'>): ShopRow[] {
  const needle = query.trim().toLowerCase()
  const rows: ShopRow[] = []
  for (const itemId of itemsOnSale(data)) {
    const item = data.item(itemId)
    const price = priceToBuy(state, data, itemId)
    if (item === undefined || price === undefined || item.type === 'Card') continue
    const kind = itemFilter(item)
    if (!matchesFilter(item, filter)) continue
    if (needle !== '' && !item.name.toLowerCase().includes(needle)) continue
    rows.push({ key: `b:${itemId}`, itemId, name: item.name, type: item.type, filter: kind, price, subtitle: `${zeny(price)} · weight ${item.weight / 10}` })
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name) || a.itemId - b.itemId)
}

/** The item ids of the latest `drop` and `autoSold` events, newest first, each once. */
export function recentItemIds(feed: readonly FeedEntry[]): number[] {
  const seen = new Set<number>()
  for (let at = feed.length - 1; at >= 0; at--) {
    const event = feed[at]!.event
    if (event.kind === 'drop' || event.kind === 'autoSold') seen.add(event.itemId)
  }
  return [...seen]
}

/** What the characters' job goals still need from storage, per item id: the largest shortfall and the job(s) asking. */
export interface JobNeed {
  /** The job name when one job needs it, else "2 jobs" (the count). */
  job: string
  /** How many jobs ask for the item. */
  count: number
  missing: number
}

/**
 * Every character's job goal checklist, folded by hand-in item: how many are still missing (need minus have) and for
 * which job. Several characters needing one item keep the larger shortfall. Uses the same rows as the job card.
 */
export function jobNeeds(state: GameState, data: GameData): Map<number, JobNeed> {
  const found = new Map<number, { jobs: Set<string>; missing: number }>()
  for (const character of Object.values(state.characters)) {
    const goal = character.jobGoal ?? null
    if (goal === null) continue
    const offer = jobChangeRows(character, data, state).find((candidate) => candidate.row.toJob === goal)
    if (offer === undefined) continue
    const jobName = data.job(goal)?.displayName ?? goal
    for (const row of checklist(character, offer, data, state)) {
      if (row.itemId === undefined || row.ok) continue
      const missing = Number(row.need) - Number(row.have)
      if (!(missing > 0)) continue
      const entry = found.get(row.itemId) ?? { jobs: new Set<string>(), missing: 0 }
      entry.jobs.add(jobName)
      entry.missing = Math.max(entry.missing, missing)
      found.set(row.itemId, entry)
    }
  }
  const needs = new Map<number, JobNeed>()
  for (const [itemId, { jobs, missing }] of found) needs.set(itemId, { job: jobs.size === 1 ? [...jobs][0]! : `${jobs.size} jobs`, count: jobs.size, missing })
  return needs
}

/** "Swordman needs 20", or "2 jobs need 35". */
export function needText(need: JobNeed): string {
  return `${need.job} ${need.count > 1 ? 'need' : 'needs'} ${need.missing.toLocaleString('en-US')}`
}

/**
 * Everything `jobNeeds` reads from the characters, as one short string: who aims at which job from which job (and
 * whether a change is running). Levels, skill points and exp do not change an item line, so a combat tick leaves it as it was.
 */
export function jobGoalSignature(state: GameState): string {
  return Object.values(state.characters)
    .map((character) => `${character.id}:${character.job}:${character.jobGoal ?? ''}:${(character.jobChange ?? null) === null ? 0 : 1}`)
    .join('|')
}

/**
 * What Sell loot keeps, per item id (Task 5.3 fix 1, fix F2): the sum over characters of the largest amount each
 * character's next job change asks for, whatever its goal and whether it is met already. Each character changes job
 * once, so per character the largest ask of its next offers counts; the hand-in items all come from the one shared
 * storage, so the characters' amounts add up. Read from `jobChangeRows` (every job each character can change to next),
 * so the rules stay in game-core. Selling cannot be undone, so only the excess above this is loot.
 */
export function jobKeep(state: GameState, data: GameData): Map<number, number> {
  const keep = new Map<number, number>()
  for (const character of Object.values(state.characters)) {
    const own = new Map<number, number>()
    for (const { row } of jobChangeRows(character, data)) {
      for (const need of row.items) own.set(need.itemId, Math.max(own.get(need.itemId) ?? 0, need.amount))
    }
    for (const [itemId, amount] of own) keep.set(itemId, (keep.get(itemId) ?? 0) + amount)
  }
  return keep
}

/**
 * The plain items the game itself takes from the shared storage (fix F1), which Sell loot must never sell: every
 * character's restock list (`restockParty` takes from storage first), what its switched-on rules use up
 * (`ruleSupplies`: gemstones, traps, Acid Bottle …), the food of the pet out with it and of its homunculus (the
 * fields companion upkeep reads: `Character.petId` into `Account.pets`, then the pet row; `Character.homunculus` kind,
 * then its row), and the Embryo a homunculus is made from.
 */
export function supplyKeep(state: GameState, data: GameData): ReadonlySet<number> {
  const ids = new Set<number>([EMBRYO_ITEM_ID])
  const pets = state.account.pets ?? {}
  for (const character of Object.values(state.characters)) {
    for (const rule of character.restock) ids.add(rule.itemId)
    for (const itemId of ruleSupplies(character, data, state)) ids.add(itemId)
    const petId = character.petId ?? null
    const pet = petId !== null && Object.hasOwn(pets, petId) ? pets[petId] : undefined
    const petFood = pet === undefined ? null : (data.pet(pet.mobId)?.foodItemId ?? null)
    if (petFood !== null) ids.add(petFood)
    const homunculus = character.homunculus ?? null
    const homunculusFood = homunculus === null ? undefined : homunculusRow(data, homunculus.kind)?.foodItemId
    if (homunculusFood !== undefined) ids.add(homunculusFood)
  }
  return ids
}

/**
 * Everything `supplyKeep` reads from the characters, as one short string: restock item ids, the switched-on rules'
 * actions, the pet out and the homunculus kind. A combat tick leaves it as it was. (Worn gear, which can make
 * gemstones free, is followed by the screen's worn-pieces string.)
 */
export function supplySignature(state: GameState): string {
  const pets = state.account.pets ?? {}
  let out = ''
  for (const id in state.characters) {
    const character = state.characters[id]!
    out += `${id}:${character.restock.map((rule) => rule.itemId).join(',')}:`
    for (const rule of character.skillRules) {
      if (rule.enabled === false) continue
      const action = rule.then
      out += action.kind === 'item' ? `i${action.itemId},` : action.kind === 'skill' ? `s${action.skillId}.${action.level},` : ''
    }
    const petId = character.petId ?? null
    const pet = petId !== null && Object.hasOwn(pets, petId) ? pets[petId] : undefined
    out += `:${pet?.mobId ?? ''}:${character.homunculus?.kind ?? ''}|`
  }
  return out
}

const oresOf = new WeakMap<GameData, ReadonlySet<number>>()

/** Every refine material in the refine tables (Phracon, Emveretarcon, Oridecon, Elunium, enriched ores) and the rough ores they are made from. */
export function refineOres(data: GameData): ReadonlySet<number> {
  let ores = oresOf.get(data)
  if (ores === undefined) {
    const ids = new Set<number>()
    for (const table of data.refine) for (const step of table.steps) for (const cost of step.costs) ids.add(cost.materialItemId)
    for (const [ore, rough] of Object.entries(ROUGH_ORE)) ids.add(Number(ore)).add(rough)
    ores = ids
    oresOf.set(data, ores)
  }
  return ores
}
