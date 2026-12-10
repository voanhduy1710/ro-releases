import { Pressable, StyleSheet, View } from 'react-native'
import type { Character, GameData, GameState, WornSlot } from '@ro-idle/game-core'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { colors } from '../../ui/theme.ts'
import { CharacterPreview } from './CharacterCard.tsx'
import { LEFT_SLOTS, RIGHT_SLOTS, wornIn, type SlotInfo } from './equip-options.ts'

interface Props {
  character: Character
  state: GameState
  data: GameData
  selected: WornSlot | 'ammo'
  onSelect: (slot: WornSlot) => void
}

/** The orange frame around the chosen place; every place keeps the same size so nothing shifts when it is picked. */
const ring = 2

function Slot({ info, character, state, data, selected, onSelect, mirrored }: Props & { info: SlotInfo; mirrored: boolean }) {
  const worn = wornIn(character, info.slot, state, data)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${info.title}: ${worn?.name ?? 'empty'}`}
      onPress={() => onSelect(info.slot)}
      style={[styles.slot, mirrored && { flexDirection: 'row-reverse' }]}
      testID={`slot-${info.slot}`}
    >
      <View style={[styles.ring, selected === info.slot && styles.ringOn]}>
        {worn !== null ? <ItemIcon itemId={worn.itemId} name={worn.name} /> : <View style={styles.empty} />}
      </View>
      <Text kind="small" tone="muted" numberOfLines={1} style={{ width: 44, textAlign: mirrored ? 'right' : 'left' }}>
        {info.label}
      </Text>
    </Pressable>
  )
}

/** The client's equipment window: places down both sides and the figure between them. Each place is 50 px or more to touch. */
export function PaperDoll(props: Props) {
  return (
    <View style={styles.doll}>
      <View style={styles.column}>
        {LEFT_SLOTS.map((info) => (
          <Slot key={info.slot} {...props} info={info} mirrored={false} />
        ))}
      </View>
      <View style={styles.middle}>
        <CharacterPreview character={props.character} width={96} height={136} />
      </View>
      <View style={styles.column}>
        {RIGHT_SLOTS.map((info) => (
          <Slot key={info.slot} {...props} info={info} mirrored />
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  doll: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.doll, borderWidth: 1, borderColor: colors.iconBoxBorder, padding: 4 },
  column: { gap: 4 },
  middle: { alignItems: 'center' },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ring: { padding: ring, borderWidth: ring, borderColor: 'transparent' },
  ringOn: { borderColor: colors.ringOn },
  empty: { width: 50, height: 50, backgroundColor: colors.iconBox, borderWidth: 1, borderColor: colors.iconBoxBorder, borderStyle: 'dashed' }
})
