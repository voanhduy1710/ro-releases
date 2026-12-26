import { STATS } from '@ro-idle/game-data'
import { effectNote, PARTS_IN_A_LIST, pieceNotes } from '../storage/effect-note.ts'
import { canWear, isTwoHanded, refineBonus, statBonus, bonusValue, type Character, type Derived, type GameData, type GameState, type WornSlot } from '@ro-idle/game-core'

/** One place on the paper doll. */
export interface SlotInfo {
  slot: WornSlot
  /** Short name beside the slot. */
  label: string
  /** Full name for the list's title. */
  title: string
}

/** The two columns of the paper doll, top to bottom, as the client's equipment window arranges them. */
export const LEFT_SLOTS: readonly SlotInfo[] = [
  { slot: 'headTop', label: 'Upper', title: 'Upper headgear' },
  { slot: 'headLow', label: 'Lower', title: 'Lower headgear' },
  { slot: 'rightHand', label: 'R-hand', title: 'Right hand' },
  { slot: 'garment', label: 'Robe', title: 'Robe' },
  { slot: 'accessoryLeft', label: 'Acc 1', title: 'Accessory 1' }
]
export const RIGHT_SLOTS: readonly SlotInfo[] = [
  { slot: 'headMid', label: 'Middle', title: 'Middle headgear' },
  { slot: 'armor', label: 'Body', title: 'Body armour' },
  { slot: 'leftHand', label: 'L-hand', title: 'Left hand' },
  { slot: 'shoes', label: 'Shoes', title: 'Shoes' },
  { slot: 'accessoryRight', label: 'Acc 2', title: 'Accessory 2' }
]

/** What a worn slot shows: nothing, or the item and how far it is refined. */
export interface WornView {
  pieceId: string
  itemId: number
  name: string
  refine: number
}

export function wornIn(character: Character, slot: WornSlot, state: GameState, data: GameData): WornView | null {
  const pieceId = character.equipment[slot]
  const piece = pieceId === undefined ? undefined : state.account.storage.pieces[pieceId]
  const item = piece === undefined ? undefined : data.item(piece.itemId)
  if (pieceId === undefined || piece === undefined || item === undefined) return null
  return { pieceId, itemId: item.id, name: item.name, refine: piece.refine }
}

/** One line of the list under the paper doll: a piece in the shared storage that goes in the chosen place. */
export interface EquipOption {
  pieceId: string
  itemId: number
  /** `+4 Sword`. */
  name: string
  /** `[Poring Card]`, one per card. */
  cards: string[]
  /** `ATK 53`, `DEF 17`, with " · uses both hands" where it applies. */
  detail: string
  /** What of the piece and of its cards does nothing in this version, one line each. */
  notes: string[]
  /** False for what cannot be put on now; `reason` says why. */
  allowed: boolean
  reason: string | null
  /** The character wears this very piece in this place now; the button offers "Remove". */
  wornNow: boolean
}

const placeOf = (slot: WornSlot) => (slot === 'accessoryLeft' || slot === 'accessoryRight' ? 'accessory' : slot)

/**
 * What the shared storage holds for one place of one character: every piece that belongs there, wearable ones
 * first. The reason a piece is refused is the engine's own (`canWear`), or whose it is when someone else wears it.
 * A one-handed weapon is offered for the left hand only when the character may dual wield.
 */
export function equipOptions(character: Character, slot: WornSlot, state: GameState, data: GameData): EquipOption[] {
  const place = placeOf(slot)
  const options: EquipOption[] = []
  for (const piece of Object.values(state.account.storage.pieces)) {
    const item = data.item(piece.itemId)
    if (item === undefined) continue
    const refusal = canWear(character, item, slot, state, data)
    const belongs = item.slotsWorn.includes(place) || (slot === 'leftHand' && refusal === null)
    if (!belongs) continue
    const wornNow = character.equipment[slot] === piece.id
    const holder = Object.values(state.characters).find((other) => Object.values(other.equipment).includes(piece.id) && !(other.id === character.id && wornNow))
    const reason = wornNow ? null : holder !== undefined ? (holder.id === character.id ? 'Worn in another place' : `Worn by ${holder.name}`) : (refusal?.message ?? null)
    const stat = item.type === 'Weapon' ? `ATK ${item.attack}` : `DEF ${item.defense}`
    options.push({
      pieceId: piece.id,
      itemId: item.id,
      name: piece.refine > 0 ? `+${piece.refine} ${item.name}` : item.name,
      cards: piece.cards.map((id) => `[${data.item(id)?.name ?? 'Card'}]`),
      detail: isTwoHanded(item) ? `${stat} · uses both hands` : stat,
      notes: pieceNotes(item.id, piece.cards, data, PARTS_IN_A_LIST),
      allowed: reason === null,
      reason,
      wornNow
    })
  }
  return options.sort((a, b) => Number(b.wornNow) - Number(a.wornNow) || Number(b.allowed) - Number(a.allowed) || a.name.localeCompare(b.name))
}

/** One arrow type of the ammunition row. */
export interface AmmoOption {
  itemId: number
  name: string
  /** What of it does nothing in this version, or null. */
  note: string | null
  selected: boolean
  allowed: boolean
  reason: string | null
}

/** The arrow types the account has unlocked, with the one in use marked and why one does not fit. */
export function ammoOptions(character: Character, state: GameState, data: GameData): AmmoOption[] {
  const options: AmmoOption[] = []
  for (const itemId of state.account.unlockedArrows) {
    const item = data.item(itemId)
    if (item === undefined) continue
    const refusal = canWear(character, item, 'ammo', state, data)
    options.push({ itemId, name: item.name, note: effectNote(item, data, PARTS_IN_A_LIST)?.text ?? null, selected: character.ammo === itemId, allowed: refusal === null, reason: refusal?.message ?? null })
  }
  return options
}

/** What the worn gear gives, one short line each; a line is left out when the gear gives nothing of it. */
export function gearSummary(derived: Derived): string[] {
  const lines: string[] = []
  const attack = derived.weaponAtk + refineBonus(derived.bonuses).weaponAtk
  if (derived.weaponType !== 'Fist') lines.push(`Weapon ATK ${attack}`)
  if (derived.def > 0) lines.push(`DEF ${derived.def}`)
  if (derived.mdef > 0) lines.push(`MDEF ${derived.mdef}`)
  for (const stat of STATS) {
    const bonus = statBonus(derived.bonuses, stat)
    if (bonus !== 0) lines.push(`${stat.toUpperCase()} ${bonus > 0 ? '+' : ''}${bonus}`)
  }
  const maxHp = bonusValue(derived.bonuses, 'maxHp')
  const maxSp = bonusValue(derived.bonuses, 'maxSp')
  if (maxHp !== 0) lines.push(`Max HP ${maxHp > 0 ? '+' : ''}${maxHp}`)
  if (maxSp !== 0) lines.push(`Max SP ${maxSp > 0 ? '+' : ''}${maxSp}`)
  return lines
}
