import { useState } from 'react'
import { View } from 'react-native'
import { getGameData } from '../../data/game-data.ts'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { NoteLine, useSend } from '../party/use-send.tsx'
import { itemFacts } from './item-facts.ts'
import type { StorageRow } from './storage-rows.ts'

const data = getGameData()
const zeny = (amount: number): string => `${amount.toLocaleString('en-US')}z`

/** Who wears a piece, by name, or null. Read off the characters' equipment. */
function useWearer(pieceId: string): string | null {
  return useGame((store) => {
    for (const character of Object.values(store.state.characters)) {
      for (const worn of Object.values(character.equipment)) if (worn === pieceId) return character.name
    }
    return null
  })
}

/**
 * Stage 4 Task 8: one piece of equipment - its refine, each card slot (filled or empty), who wears it, sell, and the
 * ways to the Refine and Cards screens for this piece (`onOpenRoute` gets `/refine?piece=…` or `/cards?piece=…`; the
 * route file passes the router in, so this screen does not need expo-router itself).
 */
export function PieceDetail({ row, onClose, onOpenRoute }: { row: StorageRow & { pieceId: string }; onClose: () => void; onOpenRoute?: (route: string) => void }) {
  const piece = useGame((store) => store.state.account.storage.pieces[row.pieceId])
  const wearer = useWearer(row.pieceId)
  const { note, send } = useSend()
  const [confirmSell, setConfirmSell] = useState(false)
  const item = data.item(row.itemId)
  if (item === undefined || piece === undefined) return null
  const slots = Math.max(item.slots, piece.cards.length)
  const cardLines = Array.from({ length: slots }, (_, at) => {
    const cardId = piece.cards[at]
    return cardId === undefined ? 'empty slot' : (data.item(cardId)?.name ?? `card ${cardId}`)
  })
  const valuable = piece.refine > 0 || piece.cards.length > 0
  const sell = (): void => {
    setConfirmSell(false)
    if (send({ kind: 'sell', pieceId: row.pieceId })) onClose()
  }
  if (confirmSell) {
    const what = [piece.refine > 0 ? `+${piece.refine} refine` : null, piece.cards.length > 0 ? `${piece.cards.length === 1 ? 'a card' : `${piece.cards.length} cards`} (${cardLines.filter((line) => line !== 'empty slot').join(', ')})` : null]
      .filter((part) => part !== null)
      .join(' and ')
    return (
      <Popup
        visible
        title="Sell this piece?"
        onRequestClose={() => setConfirmSell(false)}
        buttons={[
          { label: 'Cancel', onPress: () => setConfirmSell(false) },
          { label: `Sell for ${zeny(row.sellEach)}`, onPress: sell }
        ]}
      >
        <Text tone="bad">{`${row.name} has ${what}. An NPC pays only ${zeny(row.sellEach)}, the base price: the refine and the cards are lost.`}</Text>
      </Popup>
    )
  }
  const go = (route: string): void => {
    onClose()
    onOpenRoute?.(route)
  }
  return (
    <Popup visible title={row.name} onRequestClose={onClose} buttons={[{ label: 'Close', onPress: onClose }]}>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <ItemIcon itemId={row.itemId} name={item.name} />
          <View style={{ flex: 1 }}>
            {itemFacts(item, row.sellEach).map((fact) => (
              <Text key={fact.label} kind="small">
                <Text kind="small" tone="muted">
                  {fact.label}:{' '}
                </Text>
                {fact.value}
              </Text>
            ))}
          </View>
        </View>
        <Text>Refine: +{piece.refine}</Text>
        <Text>{slots === 0 ? 'No card slot' : `Cards: ${cardLines.join(', ')}`}</Text>
        <Text tone={wearer === null ? 'muted' : 'info'}>
          {wearer === null ? 'Not worn' : `Worn by ${wearer}`}
        </Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Button label="Refine" disabled={onOpenRoute === undefined} onPress={() => go(`/refine?piece=${encodeURIComponent(row.pieceId)}`)} style={{ flex: 1 }} testID="piece-refine" />
          <Button label="Cards" disabled={onOpenRoute === undefined} onPress={() => go(`/cards?piece=${encodeURIComponent(row.pieceId)}`)} style={{ flex: 1 }} testID="piece-cards" />
        </View>
        {row.sellEach > 0 ? (
          <Button
            label={wearer === null ? `Sell for ${zeny(row.sellEach)}` : 'Worn: take it off to sell'}
            disabled={wearer !== null}
            onPress={() => (valuable ? setConfirmSell(true) : sell())}
            testID="piece-sell"
          />
        ) : (
          <Text kind="small" tone="muted">
            NPCs do not buy this item.
          </Text>
        )}
        <NoteLine note={note} />
      </View>
    </Popup>
  )
}
