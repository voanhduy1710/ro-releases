import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { cardChoices, slotLines, type CardChoice } from './card-view.ts'
import { FactLine, NoteLine, WarningBox, plain } from './refine-parts.tsx'
import { PiecePicker } from './refine-piece-picker.tsx'
import { sendForEvents } from './refine-send.ts'
import { pieceLabel, slottedPieces, wearerName } from './refine-view.ts'

type Note = { text: string; good: boolean }

/**
 * Card slotting (stage 6 Task 2): a piece's slots, used and free, and the cards in the storage that fit it
 * (`compatibleCards`). Tapping a card asks first — a slotted card stays in the piece for good — then sends
 * `slotCard`. Opened without a piece it lists the pieces with card slots.
 */
export function CardScreen({ pieceId }: { pieceId: string | null }) {
  const [chosen, setChosen] = useState<string | null>(pieceId)
  const [picking, setPicking] = useState(pieceId === null)
  const [asking, setAsking] = useState<CardChoice | null>(null)
  const [note, setNote] = useState<Note | null>(null)
  const data = useGame((store) => store.data)
  const storage = useGame((store) => store.state.account.storage)
  const piece = chosen === null ? undefined : storage.pieces[chosen]
  const cards = useMemo(() => (piece === undefined ? [] : cardChoices(piece, storage, data)), [piece, storage, data])
  const choices = useMemo(() => (picking || piece === undefined ? slottedPieces(gameStore.getState().state, data) : []), [picking, piece, storage, data])

  if (picking || piece === undefined) {
    return (
      <Scroller contentStyle={{ padding: 12, gap: 10 }}>
        {chosen !== null && piece === undefined ? <Text tone="muted">That piece is no longer in the storage.</Text> : null}
        <PiecePicker
          title="Pick a piece to card"
          choices={choices}
          emptyText="No piece in the storage has card slots."
          onPick={(id) => {
            setChosen(id)
            setPicking(false)
            setNote(null)
          }}
        />
      </Scroller>
    )
  }

  const label = pieceLabel(piece, data)
  const slots = slotLines(piece, data)
  const free = slots.filter((slot) => slot === null).length
  const worn = wearerName(gameStore.getState().state, piece.id)

  const slot = (card: CardChoice) => {
    setAsking(null)
    const { error, events } = sendForEvents({ kind: 'slotCard', pieceId: piece.id, cardItemId: card.cardItemId })
    const done = events.some((event) => event.kind === 'cardSlotted')
    setNote(error !== null ? { text: plain(error.message), good: false } : { text: done ? `${card.name} is now in ${label}.` : 'Nothing changed.', good: done })
  }

  return (
    <Scroller contentStyle={{ padding: 12, gap: 10 }}>
      <Window title="Piece">
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <ItemIcon itemId={piece.itemId} name={label} />
          <View style={{ flex: 1 }}>
            <Text kind="heading">{label}</Text>
            <Text kind="small" tone="muted">
              {worn === null ? 'not worn' : `worn by ${worn}`}
            </Text>
          </View>
          <Button label="Change" minWidth={72} onPress={() => setPicking(true)} testID="change-piece" />
        </View>
        <FactLine label="Free slots" value={`${free} of ${slots.length}`} tone={free > 0 ? 'good' : 'muted'} />
        {slots.map((name, index) => (
          <FactLine key={index} label={`Slot ${index + 1}`} value={name ?? 'empty'} {...(name === null && { tone: 'muted' as const })} />
        ))}
      </Window>

      {note !== null ? <NoteLine {...note} /> : null}

      <Window title="Cards that fit">
        <Text kind="small" tone="bad" style={{ marginBottom: 4 }}>
          A slotted card cannot be taken out again.
        </Text>
        {free === 0 ? (
          <Text tone="muted">Every slot is used.</Text>
        ) : cards.length === 0 ? (
          <Text tone="muted">The storage holds no card that goes into this piece.</Text>
        ) : (
          cards.map((card, index) => (
            <ListRow
              key={card.cardItemId}
              testID={`card-${card.cardItemId}`}
              title={card.name}
              subtitle={card.subtitle}
              {...(card.note !== null && { note: card.note })}
              left={<ItemIcon itemId={card.cardItemId} name={card.name} />}
              right={<Text kind="label" tone="info">Slot</Text>}
              onPress={() => setAsking(card)}
              last={index === cards.length - 1}
            />
          ))
        )}
      </Window>

      <Popup
        visible={asking !== null}
        title={asking === null ? '' : `Slot ${asking.name}?`}
        onRequestClose={() => setAsking(null)}
        buttons={[
          { label: 'Cancel', onPress: () => setAsking(null) },
          { label: 'Slot for good', onPress: () => asking !== null && slot(asking) }
        ]}
      >
        <View style={{ gap: 6 }}>
          <Text>{asking === null ? '' : `${asking.name} goes into ${label}.`}</Text>
          {asking !== null && asking.fullNote !== null ? (
            <Text tone="bad" testID="card-note">
              {asking.fullNote}
            </Text>
          ) : null}
          <WarningBox>This is permanent: a card cannot be taken out of a piece again.</WarningBox>
        </View>
      </Popup>
    </Scroller>
  )
}
