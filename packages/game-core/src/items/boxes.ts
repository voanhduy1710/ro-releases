import type { ItemGroup, ItemGroupSub } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { invalid, isWhole, refuse } from '../engine/command-kit.ts'
import { changeStack, openDraft, storeItem } from '../engine/draft.ts'
import type { GameEvent } from '../fight/events.ts'
import { createRng } from '../rng.ts'
import type { Rng } from '../rng.ts'
import type { GameState } from '../state/types.ts'
import { applyAutoSell } from '../storage/auto-sell.ts'
import { tuning } from '../tuning.ts'

/**
 * Boxes (stage 6 Task 7): items whose script is `getgroupitem(IG_X)`, imported as an `openGroup` effect, and the
 * item groups of `db/pre-re/item_group_db.yml` (`item-groups.json`). No script is read at run time.
 *
 * The roll is the reference's `ItemGroupDatabase::pc_get_itemgroup` (itemdb.cpp:3122-3145, reached from
 * `getgroupitem`, script.cpp:23225-23242): every sub-group of the group is rolled once, whatever its number. A
 * `Random` sub-group gives one entry picked with weight `rate` out of the sub-group's total (`get_random_itemsubgroup`,
 * itemdb.cpp:2961-2975: a position 1..total_rate, walked through the entries); an `All` sub-group gives every entry
 * (itemdb.cpp:3139-3141). An entry gives `amount` of its item (`pc_get_itemgroup_sub`, itemdb.cpp:3046-3119; a
 * piece of equipment is one item each, so `amount` pieces).
 *
 * Builder's calls: a `SharedPool` sub-group (the reference's default when no `Algorithm` is written, itemdb.cpp:3438;
 * `pc_get_itemgroup` rolls it with `get_random_itemsubgroup`, itemdb.cpp:2978-3008) takes positions away as items are
 * given and is refilled when empty, which needs a counter per sub-group in the save; no sub-group of the reference
 * is `SharedPool`, so it is rolled as `Random` here. A group with an entry of an item the data lacks never gets that
 * entry (the importer drops it). A box a box gives is NOT opened again by itself. Duration, Announced, Named, Bound,
 * refine / grade ranges and random options of an entry are ignored.
 */

type OpenBoxes = Extract<Command, { kind: 'openBoxes' }>

/** The group names an item opens when used: its `openGroup` effects, in script order (some boxes call it several times). */
export function boxGroups(data: GameData, itemId: number): string[] {
  const item = data.item(itemId)
  if (item === undefined) return []
  const names: string[] = []
  for (const effect of item.effects) if (effect.kind === 'openGroup') names.push(effect.group)
  return names
}

/** True when the item is a box. */
export const isBox = (data: GameData, itemId: number): boolean => boxGroups(data, itemId).length > 0

/** One roll of a `Random` sub-group: a position 1..total picks the entry that covers it. Null for a sub-group without weight. */
export function pickWeighted(sub: ItemGroupSub, rng: Rng): ItemGroupSub['entries'][number] | null {
  let total = 0
  for (const entry of sub.entries) total += entry.rate
  if (total <= 0) return null
  const position = rng.int(1, total)
  let at = 1
  for (const entry of sub.entries) {
    at += entry.rate
    if (at > position) return entry
  }
  return null
}

/** Rolls the group once, adding what it gives to `into` (item id to amount). */
export function rollGroup(group: ItemGroup, rng: Rng, into: Map<number, number>): void {
  for (const sub of group.subGroups) {
    if (sub.algorithm === 'All') {
      for (const entry of sub.entries) into.set(entry.itemId, (into.get(entry.itemId) ?? 0) + entry.amount)
      continue
    }
    const entry = pickWeighted(sub, rng)
    if (entry !== null) into.set(entry.itemId, (into.get(entry.itemId) ?? 0) + entry.amount)
  }
}

/**
 * Opens `amount` boxes of `itemId` from the shared storage with the given random source. The state's `rngState` is
 * set from `rng` on success. Refused (the very state back) with `unknownItem`, `notABox`, `invalidInput` or
 * `notEnoughInStorage`; nothing is rolled then, so the random state does not move.
 */
export function openBox(state: GameState, data: GameData, rng: Rng, itemId: number, amount: number): CommandResult {
  const item = typeof itemId === 'number' ? data.item(itemId) : undefined
  if (item === undefined) return refuse(state, { kind: 'unknownItem', itemId: Number(itemId), message: `There is no item ${String(itemId)}.` })
  const groups = boxGroups(data, itemId)
  if (groups.length === 0) return refuse(state, { kind: 'notABox', itemId, message: `${item.name} is not a box.` })
  if (!isWhole(amount, 1, tuning.maxBoxesPerCommand)) {
    return invalid(state, 'amount', `The amount must be 1 to ${tuning.maxBoxesPerCommand}.`)
  }
  const have = state.account.storage.stacks[itemId] ?? 0
  if (have < amount) {
    return refuse(state, { kind: 'notEnoughInStorage', itemId, have, message: `The storage holds ${have} ${item.name}, not ${amount}.` })
  }

  // A group the data lacks would otherwise consume the box and give nothing: refuse the whole command first.
  const rolled: ItemGroup[] = []
  for (const name of groups) {
    const group = data.itemGroup(name)
    if (group === undefined) return refuse(state, { kind: 'notABox', itemId, message: `${item.name} opens the group ${name}, which the data lacks.` })
    rolled.push(group)
  }

  const given = new Map<number, number>()
  for (let n = 0; n < amount; n++) for (const group of rolled) rollGroup(group, rng, given)

  const draft = openDraft(state)
  const atMs = state.clockMs
  changeStack(draft, itemId, -amount)
  const events: GameEvent[] = []
  const items: Record<number, number> = {}
  const sold: GameEvent[] = []
  for (const [id, count] of given) {
    items[id] = count
    const pieces = storeItem(draft, data, id, count)
    if (pieces.length > 0) continue
    // A box that a box gave is never auto-sold: a rule on that box type (keep 0, say) would sell the player's
    // remaining unopened boxes in the middle of this command.
    if (isBox(data, id)) continue
    const autoSold = applyAutoSell(draft, data, id, atMs)
    if (autoSold !== null) sold.push(autoSold)
  }
  events.push({ kind: 'boxesOpened', atMs, itemId, opened: amount, items }, ...sold)
  draft.state.rngState = rng.state()
  return { state: draft.state, error: null, events }
}

/** The `openBoxes` command: `openBox` with the game's own random source. */
export function openBoxes(state: GameState, data: GameData, command: OpenBoxes): CommandResult {
  return openBox(state, data, createRng(state.rngState), command.itemId, command.amount)
}
