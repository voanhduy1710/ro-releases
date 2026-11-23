import { ROUGH_ORE, type Command } from '@ro-idle/game-core'
import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { gameStore, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { FactLine, NoteLine, WarningBox, plain } from './refine-parts.tsx'
import { PiecePicker } from './refine-piece-picker.tsx'
import { sendForEvents } from './refine-send.ts'
import { cardNames, failureWarning, pieceLabel, refineFacts, refinePieces, refineResultLines, wearerName } from './refine-view.ts'

type Note = { text: string; good: boolean }

/**
 * Refine (stage 6 Task 1): one piece of the storage, worn or not. Shows its level, the next try's chance, fee and
 * ore, how far it goes without risk, and — when the next try can fail — that a failure destroys the piece and its
 * cards. "Refine once" asks first; "Refine to safe limit" makes only tries that cannot fail. Under it, rough ore is
 * made into Oridecon and Elunium. Opened without a piece (or after one was destroyed) it lists the pieces to pick.
 */
export function RefineScreen({ pieceId }: { pieceId: string | null }) {
  const [chosen, setChosen] = useState<string | null>(pieceId)
  const [picking, setPicking] = useState(pieceId === null)
  const [confirm, setConfirm] = useState(false)
  const [notes, setNotes] = useState<Note[]>([])
  const data = useGame((store) => store.data)
  const storage = useGame((store) => store.state.account.storage)
  const zeny = useGame((store) => store.state.account.zeny)
  // The smith and fee depend on the characters (Weapon Refine, gear), so the facts follow them too.
  const characters = useGame((store) => store.state.characters)
  const piece = chosen === null ? undefined : storage.pieces[chosen]

  const facts = useMemo(() => (piece === undefined ? null : refineFacts(piece, gameStore.getState().state, data)), [piece, storage, zeny, characters, data])
  const choices = useMemo(() => (picking || piece === undefined ? refinePieces(gameStore.getState().state, data) : []), [picking, piece, storage, data])

  /** Sends a command; shows the refusal, or what the tries did, or `success` for a command that reports no events. */
  const send = (command: Command, success?: string) => {
    const { error, events } = sendForEvents(command)
    if (error !== null) setNotes([{ text: plain(error.message), good: false }])
    else {
      const lines = refineResultLines(events, data)
      setNotes(lines.length > 0 ? lines : success !== undefined ? [{ text: success, good: true }] : [])
    }
  }
  const pick = (id: string) => {
    setChosen(id)
    setPicking(false)
    setNotes([])
  }

  if (picking || piece === undefined) {
    return (
      <Scroller contentStyle={{ padding: 12, gap: 10 }}>
        {notes.map((note) => (
          <NoteLine key={note.text} {...note} />
        ))}
        {chosen !== null && piece === undefined && notes.length === 0 ? <Text tone="muted">That piece is no longer in the storage.</Text> : null}
        <PiecePicker title="Pick a piece to refine" choices={choices} emptyText="No piece in the storage can be refined." onPick={pick} />
        <OreWindow onSend={send} />
      </Scroller>
    )
  }

  const label = pieceLabel(piece, data)
  const cards = cardNames(piece, data)
  const worn = wearerName(gameStore.getState().state, piece.id)
  const climb = facts === null ? 0 : facts.safeLimit - piece.refine
  const refineOnce = () => {
    setConfirm(false)
    send({ kind: 'refine', pieceId: piece.id, times: 1, stopAtSafeLimit: false })
  }

  return (
    <Scroller contentStyle={{ padding: 12, gap: 10 }}>
      <Window title="Piece">
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <ItemIcon itemId={piece.itemId} name={label} />
          <View style={{ flex: 1 }}>
            <Text kind="heading">
              {label}
            </Text>
            <Text kind="small" tone="muted">
              {[worn === null ? 'not worn' : `worn by ${worn}`, cards.length > 0 ? `cards: ${cards.join(', ')}` : 'no cards'].join(' · ')}
            </Text>
          </View>
          <Button label="Change" minWidth={72} onPress={() => setPicking(true)} testID="change-piece" />
        </View>
        <FactLine label="Refine level" value={`+${piece.refine}`} />
      </Window>

      {facts === null ? (
        <Window title="Next try">
          <Text tone="muted">This piece is at the highest level, +{piece.refine}.</Text>
        </Window>
      ) : (
        <Window title={`Next try: +${facts.nextLevel}`}>
          <FactLine label="Chance" value={facts.safe ? `${facts.chanceText} (cannot fail)` : facts.chanceText} tone={facts.safe ? 'good' : 'bad'} />
          <FactLine label="Fee" value={facts.smithName === null ? facts.feeText : `${facts.feeText} (done by ${facts.smithName}, Weapon Refine)`} />
          <FactLine label={`Ore: ${facts.oreName}`} value={facts.oreText} />
          <FactLine label="Safe limit" value={facts.safeLimit > piece.refine ? `+${facts.safeLimit} without risk` : 'reached: every try from here can fail'} />
          <View style={{ height: 8 }} />
          {!facts.safe ? <WarningBox testID="destroy-warning">{failureWarning(cards)}</WarningBox> : null}
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
            <Button label="Refine once" onPress={() => setConfirm(true)} style={{ flex: 1 }} testID="refine-once" />
            {climb > 0 ? (
              <Button
                label={`To safe limit (+${facts.safeLimit})`}
                onPress={() => send({ kind: 'refine', pieceId: piece.id, times: climb, stopAtSafeLimit: true })}
                style={{ flex: 1 }}
                testID="refine-safe"
              />
            ) : null}
          </View>
        </Window>
      )}

      {notes.length > 0 ? (
        <View testID="refine-result">
          {notes.map((note, index) => (
            <NoteLine key={`${index}:${note.text}`} {...note} />
          ))}
        </View>
      ) : null}

      <OreWindow onSend={send} />

      {facts !== null ? (
        <Popup
          visible={confirm}
          title={`Refine ${label} to +${facts.nextLevel}?`}
          onRequestClose={() => setConfirm(false)}
          buttons={[
            { label: 'Cancel', onPress: () => setConfirm(false) },
            { label: facts.safe ? 'Refine' : 'Refine anyway', onPress: refineOnce }
          ]}
        >
          <View style={{ gap: 6 }}>
            <Text>
              Chance {facts.chanceText} · fee {facts.feeText} · 1 {facts.oreName} ({facts.oreText}).
            </Text>
            {facts.safe ? <Text tone="good">This try cannot fail.</Text> : <WarningBox>{failureWarning(cards)}</WarningBox>}
          </View>
        </Popup>
      ) : null}
    </Scroller>
  )
}

/** Five rough ores make one Oridecon or Elunium (`combineOre`). */
function OreWindow({ onSend }: { onSend: (command: Command, success: string) => void }) {
  const data = useGame((store) => store.data)
  const stacks = useGame((store) => store.state.account.storage.stacks)
  const pairs = Object.entries(ROUGH_ORE).map(([ore, rough]) => ({ ore: Number(ore) as 984 | 985, rough }))
  return (
    <Window title="Combine ore">
      <Text kind="small" tone="muted" style={{ marginBottom: 4 }}>
        5 rough ores make 1.
      </Text>
      {pairs.map(({ ore, rough }) => {
        const roughHave = stacks[rough] ?? 0
        const oreName = data.item(ore)?.name ?? `item ${ore}`
        const roughName = data.item(rough)?.name ?? `item ${rough}`
        const all = Math.max(1, Math.floor(roughHave / 5))
        return (
          <View key={ore} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }}>
            <ItemIcon itemId={ore} name={oreName} />
            <View style={{ flex: 1 }}>
              <Text kind="heading">{oreName}</Text>
              <Text kind="small" tone="muted">
                {`${roughName}: ${roughHave.toLocaleString('en-US')} · ${oreName}: ${(stacks[ore] ?? 0).toLocaleString('en-US')}`}
              </Text>
            </View>
            <Button label="Make 1" minWidth={64} onPress={() => onSend({ kind: 'combineOre', oreItemId: ore, amount: 1 }, `Made 1 ${oreName}.`)} testID={`combine-${ore}-1`} />
            {all > 1 ? (
              <Button label={`Make ${all}`} minWidth={64} onPress={() => onSend({ kind: 'combineOre', oreItemId: ore, amount: all }, `Made ${all} ${oreName}.`)} testID={`combine-${ore}-all`} />
            ) : null}
          </View>
        )
      })}
    </Window>
  )
}
