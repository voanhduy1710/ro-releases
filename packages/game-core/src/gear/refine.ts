import type { RefineCost } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { GameEvent } from '../fight/events.ts'
import { createRng } from '../rng.ts'
import { SKILL } from '../skills/ids.ts'
import type { Rng } from '../rng.ts'
import type { Character, CharacterId, EquipmentPiece, GameState, WornSlot } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { invalid, isWhole, putChangedCharacter, refuse } from '../engine/command-kit.ts'
import { changeStack, openDraft, putPiece, removePiece, takeZeny } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'

/**
 * Refining (stage 6 Task 1): the refine NPC's rules (npc/merchants/refine.txt) over the rates of
 * db/pre-re/refine.yml as imported in `refine.json`, plus the Whitesmith's Weapon Refine (skill.cpp:10593).
 */

type Refine = Extract<Command, { kind: 'refine' }>
type CombineOre = Extract<Command, { kind: 'combineOre' }>

/** The highest refine level (npc/merchants/refine.txt:673: `getequiprefinerycnt(.@part) >= 10`). */
export const MAX_REFINE = 10
/** Weapon Refine (`WS_WEAPONREFINE` in skills.json); registered as a passive in skills/merchant.ts. */
export const WEAPON_REFINE_SKILL_ID = SKILL.WS_WEAPONREFINE
/** Rough ore to the ore made from 5 of it (npc/merchants/refine.txt:251-258 Oridecon, 263-271 Elunium). */
export const ROUGH_ORE: Readonly<Record<number, number>> = { 984: 756, 985: 757 }
const ROUGH_PER_ORE = 5

export type RefineInfo = {
  group: 'Armor' | 'Weapon'
  weaponLevel: number | null
  /** The level the next try reaches. */
  nextLevel: number
  /** Chance of the next try, out of 10,000. */
  ratePer10000: number
  /** Fee of one try. */
  zeny: number
  oreItemId: number
  /** True when the next try cannot fail. */
  safe: boolean
}

/** A refine try as it will be made: the NPC's, or a Whitesmith's (`smithId`, no fee, its own chance). */
export type RefineQuote = RefineInfo & { smithId: CharacterId | null }

function normalCost(piece: EquipmentPiece, data: GameData): { info: Omit<RefineInfo, 'ratePer10000' | 'zeny' | 'oreItemId' | 'safe'>; cost: RefineCost } | null {
  const item = data.item(piece.itemId)
  if (item === undefined || !item.refineable) return null
  const group = item.type === 'Weapon' ? 'Weapon' : item.type === 'Armor' ? 'Armor' : null
  if (group === null) return null
  const level = group === 'Weapon' ? item.weaponLevel : 1
  const table = data.refine.find((t) => t.group === group && t.level === level)
  const nextLevel = piece.refine + 1
  const step = nextLevel <= MAX_REFINE ? table?.steps.find((s) => s.level === nextLevel) : undefined
  const cost = step?.costs.find((c) => c.type === 'Normal')
  if (cost === undefined) return null
  return { info: { group, weaponLevel: group === 'Weapon' ? level : null, nextLevel }, cost }
}

/**
 * What the refine NPC asks for the piece's next level: chance, fee and ore of the `Normal` route. Null when the
 * piece cannot be refined at all or is already at +10.
 */
export function refineInfo(piece: EquipmentPiece, data: GameData): RefineInfo | null {
  const found = normalCost(piece, data)
  if (found === null) return null
  const { info, cost } = found
  return { ...info, ratePer10000: cost.rate, zeny: cost.price, oreItemId: cost.materialItemId, safe: cost.rate >= 10_000 }
}

/** True when the item could be refined at some level (the reason a piece at +10 is `maxRefine`, not `notRefinable`). */
function isRefinable(piece: EquipmentPiece, data: GameData): boolean {
  return refineInfo({ ...piece, refine: 0 }, data) !== null
}

/**
 * Weapon Refine's chance in percent for a step whose `Normal` chance is `ratePer10000`, done by a smith of
 * `jobLevel` (skill.cpp:10646-10650, not a third job): `chance / 100 + (job_level - 50) / 2`, C integer division
 * (it truncates toward zero, so job level 49 gives 0 and job level 1 gives -24). Succeeds when `per > rnd() % 100`
 * (skill.cpp:10653), so above 100 it never fails and at 0 or below it never succeeds.
 */
export function weaponRefinePercent(ratePer10000: number, jobLevel: number): number {
  return Math.trunc(ratePer10000 / 100) + Math.trunc((jobLevel - 50) / 2)
}

/**
 * The best Whitesmith for the piece: someone in the roster who knows Weapon Refine at a level above the piece's
 * refine level (skill.cpp:10614: `refine >= menuskill_val` is refused; `menuskill_val` is the skill level,
 * clif.cpp:7266, 7298), for a weapon of level 1 to 4 (skill.cpp:10609-10610). The highest job level gives the best
 * chance; among equals the first in the roster.
 */
function bestSmith(piece: EquipmentPiece, info: RefineInfo, state: GameState): Character | undefined {
  if (info.group !== 'Weapon' || info.weaponLevel === null || info.weaponLevel < 1 || info.weaponLevel > 4) return undefined
  let best: Character | undefined
  for (const character of Object.values(state.characters)) {
    if ((character.skills[WEAPON_REFINE_SKILL_ID] ?? 0) <= piece.refine) continue
    if (best === undefined || character.jobLevel > best.jobLevel) best = character
  }
  return best
}

/**
 * How the next try of the piece will be made. A Whitesmith with Weapon Refine does it for no fee (skill.cpp:10652
 * takes only the ore) at its own chance; builder's call: the smith is used only when that chance is at least the
 * NPC's, so a smith below job level 50 never makes a safe step risky. Null as for `refineInfo`.
 *
 * Builder's call: the skill's SP cost (5 per use, db/pre-re/skill_db.yml, WS_WEAPONREFINE) is not charged -
 * refining is done from the storage screen, outside any fight, and SP outside fights only matters through resting.
 */
export function refineQuote(piece: EquipmentPiece, state: GameState, data: GameData): RefineQuote | null {
  const info = refineInfo(piece, data)
  if (info === null) return null
  const smith = bestSmith(piece, info, state)
  if (smith !== undefined) {
    const ratePer10000 = Math.min(Math.max(weaponRefinePercent(info.ratePer10000, smith.jobLevel), 0), 100) * 100
    if (ratePer10000 >= info.ratePer10000) return { ...info, ratePer10000, zeny: 0, safe: ratePer10000 >= 10_000, smithId: smith.id }
  }
  return { ...info, smithId: null }
}

/** The places a piece is worn in, and by whom. */
function wearerOf(state: GameState, pieceId: string): { character: Character; slots: WornSlot[] } | undefined {
  for (const character of Object.values(state.characters)) {
    const slots = (Object.keys(character.equipment) as WornSlot[]).filter((slot) => character.equipment[slot] === pieceId)
    if (slots.length > 0) return { character, slots }
  }
  return undefined
}

type Payment = { zeny: number; fromStorage: boolean }

/** What the next try costs (the fee, plus the ore when it must be bought), or null when the ore cannot be had. */
function paymentFor(quote: RefineQuote, state: GameState): Payment | null {
  const fromStorage = (state.account.storage.stacks[quote.oreItemId] ?? 0) > 0
  const orePrice = fromStorage ? 0 : tuning.refineOreShopPrice[quote.oreItemId]
  if (orePrice === undefined) return null
  return { zeny: quote.zeny + orePrice, fromStorage }
}

/**
 * The `refine` command. Each try pays first and then rolls, as the NPC does (refine.txt:809-810, then 823:
 * `getequippercentrefinery(.@part) <= rand(100)` fails, where the percent is the chance / 100, script.cpp:9716);
 * with chances that are whole percents `rng.chance(rate)` is the same test. A failure does what
 * `tuning.refineFailure` says. A worn piece that changed has its wearer worked out again, in a fight too.
 */
export function refine(state: GameState, data: GameData, command: Refine): CommandResult {
  const pieceId = command.pieceId
  const start = typeof pieceId === 'string' && Object.hasOwn(state.account.storage.pieces, pieceId) ? state.account.storage.pieces[pieceId] : undefined
  if (start === undefined) {
    return refuse(state, { kind: 'notInStorage', pieceId: String(pieceId), message: `Piece ${String(pieceId)} is not in the storage.` })
  }
  if (!isWhole(command.times, 1, tuning.maxItemAmount)) return invalid(state, 'times', `Tries are 1 to ${tuning.maxItemAmount}.`)
  if (typeof command.stopAtSafeLimit !== 'boolean') return invalid(state, 'stopAtSafeLimit', 'Stopping at the safe limit is on or off.')
  const name = data.item(start.itemId)?.name ?? `item ${start.itemId}`
  if (!isRefinable(start, data)) return refuse(state, { kind: 'notRefinable', itemId: start.itemId, message: `${name} cannot be refined.` })

  const draft = openDraft(state)
  const rng = createRng(state.rngState)
  const events: GameEvent[] = []
  let piece: EquipmentPiece | null = start
  let tries = 0
  while (piece !== null && tries < command.times) {
    const quote = refineQuote(piece, draft.state, data)
    if (quote === null) {
      if (tries === 0) return refuse(state, { kind: 'maxRefine', pieceId: start.id, message: `${name} is already +${start.refine}.` })
      break
    }
    if (command.stopAtSafeLimit && !quote.safe) break
    const payment = paymentFor(quote, draft.state)
    if (payment === null) {
      if (tries === 0) {
        const ore = data.item(quote.oreItemId)?.name ?? `item ${quote.oreItemId}`
        return refuse(state, { kind: 'noOre', oreItemId: quote.oreItemId, message: `The storage has no ${ore}.` })
      }
      break
    }
    if (draft.state.account.zeny < payment.zeny) {
      if (tries === 0) {
        return refuse(state, { kind: 'notEnoughZeny', need: payment.zeny, have: state.account.zeny, message: `A try costs ${payment.zeny} zeny.` })
      }
      break
    }
    tries++
    piece = oneTry(draft, piece, quote, payment, rng, events)
  }
  if (tries === 0) return { state, error: null, events }

  draft.state.rngState = rng.state()
  refreshWearer(draft, data, state, start.id, piece)
  return { state: draft.state, error: null, events }
}

/** Pays for and rolls one try; gives back the piece as it is after it, or null when it was destroyed. */
function oneTry(draft: Draft, piece: EquipmentPiece, quote: RefineQuote, payment: Payment, rng: Rng, events: GameEvent[]): EquipmentPiece | null {
  const atMs = draft.state.clockMs
  if (payment.zeny > 0) takeZeny(draft, payment.zeny)
  if (payment.fromStorage) changeStack(draft, quote.oreItemId, -1)
  if (rollRefine(quote.ratePer10000, rng)) {
    const refined = { ...piece, refine: piece.refine + 1 }
    putPiece(draft, refined)
    events.push({ kind: 'refined', atMs, pieceId: piece.id, itemId: piece.itemId, level: refined.refine })
    return refined
  }
  const mode = tuning.refineFailure
  if (mode === 'destroy') {
    removePiece(draft, piece.id)
    events.push({ kind: 'refineFailed', atMs, pieceId: piece.id, itemId: piece.itemId, lostCards: [...piece.cards], result: 'destroyed', level: piece.refine })
    return null
  }
  if (mode === 'downgrade' && piece.refine > 0) {
    const downgraded = { ...piece, refine: piece.refine - 1 }
    putPiece(draft, downgraded)
    events.push({ kind: 'refineFailed', atMs, pieceId: piece.id, itemId: piece.itemId, lostCards: [], result: 'downgraded', level: downgraded.refine })
    return downgraded
  }
  events.push({ kind: 'refineFailed', atMs, pieceId: piece.id, itemId: piece.itemId, lostCards: [], result: 'kept', level: piece.refine })
  return piece
}

/** One roll of a refine try with a chance out of 10,000, the way drop lines are rolled (`rewards/drops.ts`). */
export function rollRefine(ratePer10000: number, rng: Rng): boolean {
  return rng.chance(ratePer10000)
}

/**
 * The wearer of a piece that changed is stored again, which also rebuilds its fighter in a fight in progress
 * (`putChangedCharacter`); a destroyed piece comes off first, so no worn place names a piece that is gone.
 */
function refreshWearer(draft: Draft, data: GameData, before: GameState, pieceId: string, after: EquipmentPiece | null): void {
  if (after !== null && after === before.account.storage.pieces[pieceId]) return
  const worn = wearerOf(draft.state, pieceId)
  if (worn === undefined) return
  const equipment = { ...worn.character.equipment }
  if (after === null) for (const slot of worn.slots) delete equipment[slot]
  putChangedCharacter(draft, data, after === null ? { ...worn.character, equipment } : worn.character)
  // The measured rates of the wearer's party are thrown away by applyCommand (stage 4 Task 6, invalidateRatesAfterCommand),
  // which sees the worn piece change.
}

/** The `combineOre` command: 5 rough ores make one (npc/merchants/refine.txt:251-271), up to `amount` at once. */
export function combineOre(state: GameState, data: GameData, command: CombineOre): CommandResult {
  const rough = typeof command.oreItemId === 'number' && Object.hasOwn(ROUGH_ORE, command.oreItemId) ? ROUGH_ORE[command.oreItemId] : undefined
  if (rough === undefined) return invalid(state, 'oreItemId', 'Only Oridecon (984) and Elunium (985) are made from rough ores.')
  if (!isWhole(command.amount, 1, tuning.maxItemAmount)) return invalid(state, 'amount', `The amount must be 1 to ${tuning.maxItemAmount}.`)
  const have = state.account.storage.stacks[rough] ?? 0
  const made = Math.min(command.amount, Math.floor(have / ROUGH_PER_ORE))
  if (made === 0) {
    const roughName = data.item(rough)?.name ?? `item ${rough}`
    return refuse(state, { kind: 'notEnoughInStorage', itemId: rough, have, message: `One takes ${ROUGH_PER_ORE} ${roughName}.` })
  }
  const draft = openDraft(state)
  changeStack(draft, rough, -made * ROUGH_PER_ORE)
  changeStack(draft, command.oreItemId, made)
  return { state: draft.state, error: null }
}
