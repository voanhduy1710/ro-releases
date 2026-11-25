import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { Character } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { ListRow } from '../../ui/ListRow.tsx'
import { Popup } from '../../ui/Popup.tsx'
import { Scroller } from '../../ui/Scroller.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { NoticeLine, useNotice } from './notice.tsx'
import { Stepper } from './Stepper.tsx'
import { AMOUNT_STEP, carriedRows, MAX_AMOUNT, restockCandidates, restockRows, ruleSuggestions, withAmount, withoutLine } from './stock-lists.ts'
import { useStateView } from './use-derived.ts'

/** The restock list: what the character carries into the field, topped up in town. Saved through `setRestock`. */
export function RestockWindow({ character }: { character: Character }) {
  return (
    <Window title="Restock in town">
      <RestockEditor character={character} />
    </Window>
  )
}

/**
 * The restock list's lines, amounts and "Add item", without a panel round it: the Character tab puts it in its own
 * window, the party page under each member's row. Needs a `NoticeProvider` above it (refusals show there).
 */
export function RestockEditor({ character }: { character: Character }) {
  const data = useGame((store) => store.data)
  const state = useStateView()
  const { send, say } = useNotice()
  const [adding, setAdding] = useState(false)
  const rows = restockRows(character, data)
  const save = (rules: Character['restock']): boolean => send({ kind: 'setRestock', characterId: character.id, rules })
  const candidates = restockCandidates(character, data)
  const suggestions = ruleSuggestions(character, data, state)
  return (
    <View>
      {rows.length === 0 ? (
        <Text kind="body" tone="muted">
          Nothing listed. In town the party buys nothing for this character.
        </Text>
      ) : null}
      {rows.map((row) => (
        <View key={row.itemId} style={styles.stockRow}>
          <View style={styles.stockTop}>
            <ItemIcon itemId={row.itemId} name={row.name} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text kind="heading" numberOfLines={1}>
                {row.name}
              </Text>
              <Text kind="small" tone="muted">
                Buy in town up to
              </Text>
            </View>
            <Button label="×" minWidth={44} onPress={() => void save(withoutLine(character.restock, row.itemId))} testID={`remove-restock-${row.itemId}`} />
          </View>
          <View style={styles.stepper}>
            <Stepper value={row.amount} step={AMOUNT_STEP} max={MAX_AMOUNT} onChange={(amount) => void save(withAmount(character.restock, row.itemId, amount))} testID={`restock-${row.itemId}`} />
          </View>
        </View>
      ))}
      {suggestions.length > 0 ? (
        <View style={{ marginTop: 8 }}>
          <Text kind="small" tone="muted">
            What this character's rules use
          </Text>
          {suggestions.map((row, index) => (
            <ListRow
              key={row.itemId}
              title={row.name}
              left={<ItemIcon itemId={row.itemId} name={row.name} />}
              last={index === suggestions.length - 1}
              onPress={() => void save(withAmount(character.restock, row.itemId, AMOUNT_STEP))}
            />
          ))}
        </View>
      ) : null}
      <View style={{ marginTop: 8, alignItems: 'flex-start' }}>
        <Button label="Add item" onPress={() => setAdding(true)} minWidth={110} testID="add-restock" />
      </View>
      <Popup
        visible={adding}
        title="Add to restock list"
        onRequestClose={() => {
          setAdding(false)
          say(null)
        }}
        buttons={[{ label: 'Close', onPress: () => setAdding(false) }]}
      >
        <View style={{ height: 300 }}>
          <Scroller>
            {candidates.map((row, index) => (
              <ListRow
                key={row.itemId}
                title={row.name}
                left={<ItemIcon itemId={row.itemId} name={row.name} />}
                last={index === candidates.length - 1}
                onPress={() => {
                  if (save(withAmount(character.restock, row.itemId, AMOUNT_STEP))) setAdding(false)
                }}
              />
            ))}
          </Scroller>
        </View>
        <NoticeLine />
      </Popup>
    </View>
  )
}

/** Healing items the character carries now, with a way to take more from the shared storage or put some back. */
export function CarriedWindow({ character }: { character: Character }) {
  const data = useGame((store) => store.data)
  const state = useStateView()
  const { send } = useNotice()
  const rows = carriedRows(character, state, data)
  return (
    <Window title="Carried now">
      {rows.length === 0 ? (
        <Text kind="body" tone="muted">
          No potions carried and none in storage.
        </Text>
      ) : null}
      {rows.map((row) => (
        <View key={row.itemId} style={styles.stockRow}>
          <View style={styles.stockTop}>
            <ItemIcon itemId={row.itemId} name={row.name} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text kind="heading" numberOfLines={1}>
                {row.name}
              </Text>
              <Text kind="small" tone="muted">{`Carried ${row.amount} · in storage ${row.inStorage}`}</Text>
            </View>
          </View>
          <View style={styles.stepper}>
            <Stepper
              value={row.amount}
              step={AMOUNT_STEP}
              max={MAX_AMOUNT}
              onChange={(amount) => void send({ kind: 'carryItem', characterId: character.id, itemId: row.itemId, amount })}
              testID={`carry-${row.itemId}`}
            />
          </View>
        </View>
      ))}
    </Window>
  )
}

const styles = StyleSheet.create({
  stockRow: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.line },
  stockTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepper: { alignItems: 'flex-end', marginTop: 4 }
})
