import type { Item } from '@ro-idle/game-data'
import type { GameData } from './data/game-data.ts'
import { invalid, isWhole, refuse } from './engine/command-kit.ts'
import type { Command, CommandResult } from './engine/command-types.ts'
import { changeStack, openDraft, removePiece } from './engine/draft.ts'
import type { EquipmentPiece, GameState } from './state/types.ts'

/**
 * Arrow unlocks (design 6.6, stage 5 Task 15): each arrow type is crafted once and is then unlimited and weighs
 * nothing (`derive/weight.ts` leaves ammunition out, nothing uses it up). Only arrows count, and Venom Knife; the
 * other kinds of ammunition belong to the expanded jobs.
 */

/** The only non-arrow ammunition kept (Assassin's Venom Knife skill throws it). */
const VENOM_KNIFE = 'Venom_Knife'

/** True for an ammunition type this version lets the account unlock. */
export function isUnlockableAmmo(item: Item): boolean {
  return item.type === 'Ammo' && (item.ammoType === 'Arrow' || item.aegisName === VENOM_KNIFE)
}

/** The Arrow Crafting sources that make the arrow, in the order of `arrow-crafting.json`. */
export function arrowSources(data: GameData, arrowItemId: number): number[] {
  return data
    .arrowRecipes()
    .filter((recipe) => recipe.makes.some((make) => make.arrowItemId === arrowItemId))
    .map((recipe) => recipe.sourceItemId)
}

/** True when some character of the roster knows Arrow Crafting (AC_MAKINGARROW). */
export function hasArrowCrafter(state: GameState, data: GameData): boolean {
  const skillId = data.skillByName('AC_MAKINGARROW')?.id
  if (skillId === undefined) return false
  return Object.values(state.characters).some((character) => (character.skills[skillId] ?? 0) > 0)
}

/**
 * The `unlockArrow` command. Arrow Crafting (`skill_arrow_create`, skill.cpp:13523-13566) deletes one source item
 * from the inventory and makes the recipe's arrows; here the source comes out of the shared storage and the named
 * arrow type is unlocked for the account instead (builder's call: only the arrow named, as the plan's command names
 * one). An arrow no recipe makes unlocks by handing in one of itself, without a crafter (builder's call).
 */
export function unlockArrow(state: GameState, data: GameData, command: Extract<Command, { kind: 'unlockArrow' }>): CommandResult {
  if (!isWhole(command.arrowItemId, 0, Number.MAX_SAFE_INTEGER)) return invalid(state, 'arrowItemId', 'The arrow is named by its item id.')
  const arrow = data.item(command.arrowItemId)
  if (arrow === undefined || !isUnlockableAmmo(arrow)) {
    return refuse(state, { kind: 'unknownItem', itemId: Number(command.arrowItemId), message: `Item ${String(command.arrowItemId)} is not an arrow type.` })
  }
  if (state.account.unlockedArrows.includes(arrow.id)) {
    return refuse(state, { kind: 'alreadyUnlocked', itemId: arrow.id, message: `${arrow.name} is unlocked already.` })
  }
  const sources = arrowSources(data, arrow.id)
  const source = command.sourceItemId
  if (sources.length === 0 ? source !== arrow.id : !sources.includes(source)) {
    const how = sources.length === 0 ? `It is unlocked by handing in one ${arrow.name}.` : `Arrow Crafting does not make it from item ${String(source)}.`
    return invalid(state, 'sourceItemId', `${arrow.name}: ${how}`)
  }
  if (sources.length > 0 && !hasArrowCrafter(state, data)) {
    return refuse(state, { kind: 'noArrowCrafter', message: 'Nobody on the roster knows Arrow Crafting.' })
  }
  const sourceItem = data.item(source)
  const equipment = sourceItem?.type === 'Weapon' || sourceItem?.type === 'Armor'
  const piece = equipment ? handedInPiece(state, source) : undefined
  if (equipment ? piece === undefined : (state.account.storage.stacks[source] ?? 0) < 1) {
    const name = sourceItem?.name ?? `item ${source}`
    return refuse(state, { kind: 'missingItems', itemId: source, message: `The storage holds no ${name} that nobody wears.` })
  }

  const draft = openDraft(state)
  if (piece !== undefined) removePiece(draft, piece.id)
  else changeStack(draft, source, -1)
  draft.state.account = { ...draft.state.account, unlockedArrows: [...state.account.unlockedArrows, arrow.id] }
  return { state: draft.state, error: null }
}

/** The number in a piece id such as `i12`, for ordering; ids of another shape sort last. */
const pieceNumber = (id: string): number => (/^i\d+$/.test(id) ? Number(id.slice(1)) : Number.MAX_SAFE_INTEGER)

/**
 * The piece of equipment a source that is Weapon or Armor (12 of the 136, such as Snowy Horn) hands in: never one
 * a character wears; a plain one (refine 0, no cards) before any other, then the lowest piece id.
 */
function handedInPiece(state: GameState, itemId: number): EquipmentPiece | undefined {
  const worn = new Set<string>()
  for (const character of Object.values(state.characters)) for (const id of Object.values(character.equipment)) if (id !== undefined) worn.add(id)
  const plain = (piece: EquipmentPiece): number => (piece.refine === 0 && piece.cards.length === 0 ? 0 : 1)
  let best: EquipmentPiece | undefined
  for (const piece of Object.values(state.account.storage.pieces)) {
    if (piece.itemId !== itemId || worn.has(piece.id)) continue
    if (
      best === undefined ||
      plain(piece) < plain(best) ||
      (plain(piece) === plain(best) && (pieceNumber(piece.id) < pieceNumber(best.id) || (pieceNumber(piece.id) === pieceNumber(best.id) && piece.id < best.id)))
    ) {
      best = piece
    }
  }
  return best
}
