import { refineInfo, refineQuote, tuning, type EquipmentPiece, type GameData, type GameEvent, type GameState } from '@ro-idle/game-core'

/**
 * What the Refine and Cards screens show, worked out from the engine's own lookups (`refineInfo`, `refineQuote`,
 * `compatibleCards`). No rule is decided here: the commands decide, these only describe.
 */

const zeny = (amount: number): string => `${amount.toLocaleString('en-US')}z`

/** "+4 Blade [3]": the name as the storage list writes it. */
export function pieceLabel(piece: EquipmentPiece, data: GameData): string {
  const item = data.item(piece.itemId)
  const name = item === undefined ? `item ${piece.itemId}` : item.slots > 0 ? `${item.name} [${item.slots}]` : item.name
  return `${piece.refine > 0 ? `+${piece.refine} ` : ''}${name}`
}

/** The name of the character wearing the piece, or null. */
export function wearerName(state: GameState, pieceId: string): string | null {
  for (const character of Object.values(state.characters)) {
    if (Object.values(character.equipment).includes(pieceId)) return character.name
  }
  return null
}

/** The names of the cards in a piece, in slot order. */
export function cardNames(piece: EquipmentPiece, data: GameData): string[] {
  return piece.cards.map((id) => data.item(id)?.name ?? `card ${id}`)
}

/** One piece of a pick list. */
export interface PieceChoice {
  pieceId: string
  itemId: number
  label: string
  subtitle: string
}

function choice(state: GameState, data: GameData, piece: EquipmentPiece, extra: string): PieceChoice {
  const worn = wearerName(state, piece.id)
  const cards = cardNames(piece, data)
  const parts = [worn === null ? null : `worn by ${worn}`, cards.length > 0 ? cards.join(', ') : null, extra]
  return { pieceId: piece.id, itemId: piece.itemId, label: pieceLabel(piece, data), subtitle: parts.filter((p) => p !== null && p !== '').join(' · ') }
}

const byLabel = (a: PieceChoice, b: PieceChoice): number => a.label.localeCompare(b.label) || a.pieceId.localeCompare(b.pieceId)

/** Every piece of the storage the refine NPC takes (at +10 too, shown as done), by name. */
export function refinePieces(state: GameState, data: GameData): PieceChoice[] {
  const out: PieceChoice[] = []
  for (const piece of Object.values(state.account.storage.pieces)) {
    if (refineInfo({ ...piece, refine: 0 }, data) === null) continue
    const next = refineInfo(piece, data)
    out.push(choice(state, data, piece, next === null ? 'at the top' : `next +${next.nextLevel}: ${next.ratePer10000 / 100}%`))
  }
  return out.sort(byLabel)
}

/** Every piece of the storage with card slots, by name. */
export function slottedPieces(state: GameState, data: GameData): PieceChoice[] {
  const out: PieceChoice[] = []
  for (const piece of Object.values(state.account.storage.pieces)) {
    const item = data.item(piece.itemId)
    if (item === undefined || item.slots <= 0 || (item.type !== 'Weapon' && item.type !== 'Armor')) continue
    out.push(choice(state, data, piece, `${piece.cards.length}/${item.slots} slots used`))
  }
  return out.sort(byLabel)
}

/** The highest level the piece reaches by tries that cannot fail (its own level when the next try can fail). */
export function safeLimit(piece: EquipmentPiece, data: GameData): number {
  let level = piece.refine
  for (;;) {
    const info = refineInfo({ ...piece, refine: level }, data)
    if (info === null || !info.safe) return level
    level = info.nextLevel
  }
}

/** The facts of the next try (`refineFacts`). Whether it can be paid is left to the `refine` command's refusal. */
export interface RefineFacts {
  nextLevel: number
  chanceText: string
  safe: boolean
  feeText: string
  oreItemId: number
  oreName: string
  oreOwned: number
  /** "1 in storage", or how it is paid when the storage has none. */
  oreText: string
  safeLimit: number
  smithName: string | null
}

/** The next try of the piece as the screen lists it; null when the piece is at the top or cannot be refined. */
export function refineFacts(piece: EquipmentPiece, state: GameState, data: GameData): RefineFacts | null {
  const quote = refineQuote(piece, state, data)
  if (quote === null) return null
  const oreName = data.item(quote.oreItemId)?.name ?? `item ${quote.oreItemId}`
  const oreOwned = state.account.storage.stacks[quote.oreItemId] ?? 0
  const orePrice = tuning.refineOreShopPrice[quote.oreItemId]
  const oreText =
    oreOwned > 0 ? `${oreOwned.toLocaleString('en-US')} in storage` : orePrice !== undefined ? `none in storage: bought for ${zeny(orePrice)} per try` : 'none in storage'
  const smith = quote.smithId === null ? undefined : state.characters[quote.smithId]
  return {
    nextLevel: quote.nextLevel,
    chanceText: `${quote.ratePer10000 / 100}%`,
    safe: quote.safe,
    feeText: quote.zeny === 0 ? 'no fee' : zeny(quote.zeny),
    oreItemId: quote.oreItemId,
    oreName,
    oreOwned,
    oreText,
    safeLimit: safeLimit(piece, data),
    smithName: smith?.name ?? null
  }
}

/** What a failed try costs, in the words the warning uses (it follows `tuning.refineFailure`). */
export function failureWarning(cards: readonly string[]): string {
  switch (tuning.refineFailure) {
    case 'destroy':
      return `A failed try DESTROYS this piece${cards.length > 0 ? ` and the cards in it (${cards.join(', ')})` : ' and any cards in it'}. This cannot be undone.`
    case 'downgrade':
      return 'A failed try lowers the piece by one level.'
    case 'keep':
      return 'A failed try costs only the fee and the ore.'
  }
}

/** What the tries of one `refine` command did, one line each, from the engine's events. */
export function refineResultLines(events: readonly GameEvent[], data: GameData): { text: string; good: boolean }[] {
  const lines: { text: string; good: boolean }[] = []
  for (const event of events) {
    const name = (id: number) => data.item(id)?.name ?? `item ${id}`
    if (event.kind === 'refined') lines.push({ text: `Success: ${name(event.itemId)} is now +${event.level}.`, good: true })
    else if (event.kind === 'refineFailed') {
      const cards = event.lostCards.map(name)
      if (event.result === 'destroyed') {
        lines.push({ text: `Failed: +${event.level} ${name(event.itemId)} was destroyed${cards.length > 0 ? `, with ${cards.join(', ')}` : ''}.`, good: false })
      } else if (event.result === 'downgraded') lines.push({ text: `Failed: ${name(event.itemId)} dropped to +${event.level}.`, good: false })
      else lines.push({ text: `Failed: ${name(event.itemId)} stays +${event.level}.`, good: false })
    }
  }
  return lines
}
