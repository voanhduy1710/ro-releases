import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Text } from '../../ui/Text.tsx'
import { Button } from '../../ui/Button.tsx'
import { colors } from '../../ui/theme.ts'

/** Every row of the list is this high, so the list can jump to any place without measuring (`getItemLayout`). */
export const ROW_HEIGHT = 58

interface Props {
  rowKey: string
  itemId: number
  name: string
  subtitle: string
  /** The number on the right, already written ("×1,243", "320z"). */
  right: string
  /** Called with `rowKey` when the row is tapped. */
  onPress: (key: string) => void
  /** "Swordman needs 20": a character's job still needs this item. */
  need?: string | undefined
  onQuantity?: ((key: string) => void) | undefined
}

/** One row of the Items or Shop list: icon, name, a line of facts and a number. Tapping it opens the item. */
export const StorageRowItem = memo(function StorageRowItem({ rowKey, itemId, name, subtitle, right, need, onPress, onQuantity }: Props) {
  return (
    <View style={styles.row}>
    <Pressable onPress={() => onPress(rowKey)} accessibilityRole="button" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
      <ItemIcon itemId={itemId} name={name} />
      <View style={styles.text}>
        <Text kind="heading" numberOfLines={1}>
          {name}
        </Text>
        <View style={styles.sub}>
          {need !== undefined ? (
            <Text kind="small" numberOfLines={1} style={{ color: colors.warn, flexShrink: 0 }}>
              {`${need} · `}
            </Text>
          ) : null}
          <Text kind="small" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
            {subtitle}
          </Text>
        </View>
      </View>
      <Text kind="number">{right}</Text>
    </Pressable>
    {onQuantity ? <Button label="Qty" minWidth={44} onPress={() => onQuantity(rowKey)} testID={`quantity-${rowKey}`} /> : null}
    </View>
  )
})

const styles = StyleSheet.create({
  row: { height: ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  text: { flex: 1, minWidth: 0 },
  sub: { flexDirection: 'row', alignItems: 'center' }
})
