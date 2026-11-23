import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { ItemIcon } from '../../ui/ItemIcon.tsx'
import { Text } from '../../ui/Text.tsx'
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
}

/** One row of the Items or Shop list: icon, name, a line of facts and a number. Tapping it opens the item. */
export const StorageRowItem = memo(function StorageRowItem({ rowKey, itemId, name, subtitle, right, onPress }: Props) {
  return (
    <Pressable onPress={() => onPress(rowKey)} accessibilityRole="button" style={styles.row}>
      <ItemIcon itemId={itemId} name={name} />
      <View style={styles.text}>
        <Text kind="heading" numberOfLines={1}>
          {name}
        </Text>
        <Text kind="small" tone="muted" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Text kind="number">{right}</Text>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  row: { height: ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  text: { flex: 1, minWidth: 0 }
})
