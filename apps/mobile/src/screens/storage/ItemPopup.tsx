import { priceToBuy, type Command } from '@ro-idle/game-core'
import { useState } from 'react'
import { View } from 'react-native'
import { getGameData } from '../../data/game-data.ts'
import { dispatch, useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Text } from '../../ui/Text.tsx'
import { AmountField } from './AmountField.tsx'
import { effectNote } from './effect-note.ts'
import { buyCommand, effectLine, itemFacts, parseAmount, sellCommand } from './item-facts.ts'
import { zeny, type StorageRow } from './storage-rows.ts'

const data = getGameData()

interface Props {
  itemId: number
  /** The stack or piece being looked at; null for a shop item the account does not hold. */
  row: StorageRow | null
  onClose: () => void
}

/** The engine's refusal as one sentence. */
function plain(message: string): string {
  return message.endsWith('.') ? message : `${message}.`
}

/** An item's facts with the actions that apply: sell 1, sell all, sell N (a piece: sell), and buy N when a shop sells it. */
export function ItemPopup({ itemId, row, onClose }: Props) {
  const item = data.item(itemId)
  const buyEach = useGame((store) => priceToBuy(store.state, store.data, itemId))
  const [text, setText] = useState('1')
  const [note, setNote] = useState<{ text: string; good: boolean } | null>(null)
  if (item === undefined) return null
  const amount = parseAmount(text)
  const canSell = row !== null && row.sellEach > 0
  const isStack = row !== null && row.pieceId === undefined
  const effect = effectLine(item)
  const missing = effectNote(item, data)

  /** Sends one command and says what came of it. */
  const send = (command: Command, success: string) => {
    const error = dispatch(command)
    setNote(error === null ? { text: success, good: true } : { text: plain(error.message), good: false })
  }
  const sell = (count: number) => {
    if (row === null) return
    send(sellCommand(row, count), `Sold ${count > 1 ? `${count.toLocaleString('en-US')} ` : ''}${row.baseName} for ${zeny(count * row.sellEach)}.`)
  }
  const buy = () => {
    if (amount === null || buyEach === undefined) return
    send(buyCommand(itemId, amount), `Bought ${amount.toLocaleString('en-US')} ${item.name} for ${zeny(amount * buyEach)}.`)
  }

  return (
    <Popup visible title={row?.name ?? item.name} onRequestClose={onClose} buttons={[{ label: 'Close', onPress: onClose }]}>
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <ItemIcon itemId={itemId} name={item.name} />
          <View style={{ flex: 1 }}>
            {itemFacts(item, row?.sellEach ?? 0).map((fact) => (
              <Text key={fact.label} kind="small">
                <Text kind="small" tone="muted">
                  {fact.label}:{' '}
                </Text>
                {fact.value}
              </Text>
            ))}
            {isStack ? (
              <Text kind="small">
                <Text kind="small" tone="muted">
                  You have:{' '}
                </Text>
                {row.amount.toLocaleString('en-US')}
              </Text>
            ) : null}
          </View>
        </View>
        {effect !== null ? <Text kind="small">{effect}</Text> : null}
        {missing !== null ? (
          <Text kind="small" tone="muted" testID="effect-note">
            {missing.text}
          </Text>
        ) : null}
        {row !== null && row.cards.length > 0 ? <Text kind="small">Cards: {row.cards.join(', ')}</Text> : null}
        {row?.worn ? (
          <Text kind="small" tone="bad">
            Worn by a character: take it off first to sell it.
          </Text>
        ) : null}
        {row !== null && row.sellEach === 0 ? (
          <Text kind="small" tone="muted">
            NPCs do not buy this item.
          </Text>
        ) : null}
        {note !== null ? <Text tone={note.good ? 'good' : 'bad'}>{note.text}</Text> : null}

        {canSell && !isStack ? <Button label={`Sell for ${zeny(row.sellEach)}`} disabled={row.worn} onPress={() => sell(1)} /> : null}
        {canSell && isStack ? (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Button label="Sell 1" onPress={() => sell(1)} style={{ flex: 1 }} />
            <Button label="Sell all" onPress={() => sell(row.amount)} style={{ flex: 1 }} />
          </View>
        ) : null}
        {(canSell && isStack) || buyEach !== undefined ? (
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <AmountField value={text} onChangeText={setText} invalid={amount === null} />
            {canSell && isStack ? <Button label="Sell N" disabled={amount === null} onPress={() => amount !== null && sell(amount)} style={{ flex: 1 }} /> : null}
            {buyEach !== undefined ? (
              <Button
                label={amount === null ? `Buy · ${zeny(buyEach)} each` : `Buy ${amount} · ${zeny(amount * buyEach)}`}
                disabled={amount === null}
                onPress={buy}
                style={{ flex: 2 }}
              />
            ) : null}
          </View>
        ) : null}
        {amount === null && ((canSell && isStack) || buyEach !== undefined) ? (
          <Text kind="small" tone="bad">
            Type a whole number above 0.
          </Text>
        ) : null}
      </View>
    </Popup>
  )
}
