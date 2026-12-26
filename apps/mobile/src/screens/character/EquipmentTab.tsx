import { useState } from 'react'
import { LoadoutsPanel } from './LoadoutsPanel.tsx'
import { StyleSheet, View } from 'react-native'
import { shootsAmmo, type Character, type WornSlot } from '@ro-idle/game-core'
import { useGame } from '../../store/use-game.ts'
import { Button } from '../../ui/Button.tsx'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { Window } from '../../ui/Window.tsx'
import { colors } from '../../ui/theme.ts'
import { ammoOptions, equipOptions, gearSummary, LEFT_SLOTS, RIGHT_SLOTS, wornIn, type EquipOption } from './equip-options.ts'
import { useNotice } from './notice.tsx'
import { PaperDoll } from './PaperDoll.tsx'
import { useDerived, useStateView } from './use-derived.ts'

const titleOf = (slot: WornSlot): string => [...LEFT_SLOTS, ...RIGHT_SLOTS].find((info) => info.slot === slot)?.title ?? slot

/** One piece that fits the chosen place: icon, name with refine, what it is worth, cards, and Wear or Remove. */
function OptionRow({ option, last, onWear, onRemove }: { option: EquipOption; last: boolean; onWear: () => void; onRemove: () => void }) {
  return (
    <View style={[styles.row, !last && styles.line, !option.allowed && { opacity: 0.6 }]}>
      <ItemIcon itemId={option.itemId} name={option.name} dimmed={!option.allowed} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text kind="heading" numberOfLines={2}>
          {option.name}
        </Text>
        <Text kind="small" tone="muted">
          {option.wornNow ? `${option.detail} · worn now` : option.detail}
        </Text>
        {option.cards.length > 0 ? (
          <Text kind="small" tone="info">
            {option.cards.join(' ')}
          </Text>
        ) : null}
        {option.notes.map((text) => (
          <Text key={text} kind="small" tone="muted">
            {text}
          </Text>
        ))}
        {option.reason !== null ? (
          <Text kind="small" tone="bad">
            {option.reason}
          </Text>
        ) : null}
      </View>
      {option.wornNow ? (
        <Button label="Remove" onPress={onRemove} minWidth={76} testID="remove-piece" />
      ) : (
        <Button label="Wear" disabled={!option.allowed} onPress={onWear} minWidth={76} testID={`wear-${option.pieceId}`} />
      )}
    </View>
  )
}

/** Equipment: the paper doll, what the shared storage holds for the chosen place, the arrow row for a bow, and what the gear gives. */
export function EquipmentTab({ character, initialSlot }: { character: Character; initialSlot?: WornSlot | undefined }) {
  const data = useGame((store) => store.data)
  const state = useStateView()
  const derived = useDerived(character)
  const { send } = useNotice()
  const [selected, setSelected] = useState<WornSlot | 'ammo'>(initialSlot ?? 'rightHand')
  const bowUser = shootsAmmo(derived.weaponType)
  const place = selected === 'ammo' && !bowUser ? 'rightHand' : selected
  const summary = gearSummary(derived)

  const wear = (pieceId: string, slot: WornSlot): void => void send({ kind: 'equip', characterId: character.id, pieceId, slot })
  const remove = (slot: WornSlot): void => void send({ kind: 'unequip', characterId: character.id, slot })

  return (
    <>
      <LoadoutsPanel character={character} />
      <Window title="Equipment">
        <PaperDoll character={character} state={state} data={data} selected={place} onSelect={setSelected} />
        {bowUser ? (
          <View style={styles.ammoLine}>
            <Text kind="label" style={{ flex: 1 }}>
              {`Ammo: ${character.ammo === null ? 'none' : (data.item(character.ammo)?.name ?? 'unknown')}`}
            </Text>
            <Button label="Choose ammo" selected={place === 'ammo'} onPress={() => setSelected('ammo')} minWidth={120} testID="choose-ammo" />
          </View>
        ) : null}
      </Window>
      <View style={{ height: 6 }} />
      <Window title={place === 'ammo' ? 'Ammunition: choose arrows' : `${titleOf(place)}: choose`}>
        {place === 'ammo' ? (
          <AmmoList character={character} />
        ) : (
          <PieceList character={character} slot={place} onWear={wear} onRemove={remove} />
        )}
      </Window>
      <View style={{ height: 6 }} />
      <Window title="Worn gear gives">
        <Text kind="body" tone={summary.length === 0 ? 'muted' : 'normal'}>
          {summary.length === 0 ? 'Nothing worn that adds anything.' : summary.join(' · ')}
        </Text>
      </Window>
    </>
  )
}

function PieceList({ character, slot, onWear, onRemove }: { character: Character; slot: WornSlot; onWear: (pieceId: string, slot: WornSlot) => void; onRemove: (slot: WornSlot) => void }) {
  const data = useGame((store) => store.data)
  const state = useStateView()
  const options = equipOptions(character, slot, state, data)
  const worn = wornIn(character, slot, state, data)
  return (
    <>
      {options.length === 0 ? (
        <Text kind="body" tone="muted">
          {worn === null ? 'Nothing in storage fits here.' : `${worn.name} is worn here.`}
        </Text>
      ) : (
        options.map((option, index) => (
          <OptionRow key={option.pieceId} option={option} last={index === options.length - 1} onWear={() => onWear(option.pieceId, slot)} onRemove={() => onRemove(slot)} />
        ))
      )}
      {worn !== null && !options.some((option) => option.wornNow) ? <Button label="Remove" onPress={() => onRemove(slot)} /> : null}
    </>
  )
}

function AmmoList({ character }: { character: Character }) {
  const data = useGame((store) => store.data)
  const { send } = useNotice()
  const options = ammoOptions(character, useStateView(), data)
  const use = (itemId: number | null): void => void send({ kind: 'equipAmmo', characterId: character.id, itemId })
  return (
    <>
      {options.map((option, index) => (
        <View key={option.itemId} style={[styles.row, index < options.length - 1 && styles.line, !option.allowed && { opacity: 0.6 }]}>
          <ItemIcon itemId={option.itemId} name={option.name} dimmed={!option.allowed} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text kind="heading">{option.name}</Text>
            <Text kind="small" tone="muted">
              {option.selected ? 'in use · unlimited' : 'unlimited'}
            </Text>
            {option.note !== null ? (
              <Text kind="small" tone="muted">
                {option.note}
              </Text>
            ) : null}
            {option.reason !== null ? (
              <Text kind="small" tone="bad">
                {option.reason}
              </Text>
            ) : null}
          </View>
          {option.selected ? (
            <Button label="Remove" onPress={() => use(null)} minWidth={76} />
          ) : (
            <Button label="Use" disabled={!option.allowed} onPress={() => use(option.itemId)} minWidth={76} testID={`use-ammo-${option.itemId}`} />
          )}
        </View>
      ))}
    </>
  )
}

const styles = StyleSheet.create({
  ammoLine: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingVertical: 4 },
  line: { borderBottomWidth: 1, borderBottomColor: colors.line }
})
