import { Pressable, StyleSheet, Text, View } from 'react-native'

/** Plain controls for the sprite test screen. The real screens use the UI kit; this screen must not depend on it. */

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowBody}>{children}</View>
    </View>
  )
}

export function Chip({ text, active = false, onPress }: { text: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]} accessibilityRole="button">
      <Text style={styles.chipText}>{text}</Text>
    </Pressable>
  )
}

/** One of a short list, shown as a row of chips. */
export function Choice<T extends string | number>(props: { options: readonly T[]; value: T; onChange: (value: T) => void }) {
  return (
    <>
      {props.options.map((option) => (
        <Chip key={option} text={String(option)} active={option === props.value} onPress={() => props.onChange(option)} />
      ))}
    </>
  )
}

/** One of a long list: back and forward arrows around the current value. */
export function Stepper<T extends string | number>(props: { options: readonly T[]; value: T; onChange: (value: T) => void }) {
  const { options, value, onChange } = props
  const step = (by: number) => {
    const at = Math.max(0, options.indexOf(value))
    const next = options[(at + by + options.length) % options.length]
    if (next !== undefined) onChange(next)
  }
  return (
    <>
      <Chip text="◀" onPress={() => step(-1)} />
      <Text style={styles.stepValue}>{String(value)}</Text>
      <Chip text="▶" onPress={() => step(1)} />
    </>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 3 },
  rowLabel: { width: 62, color: '#9aa0b4', fontSize: 12 },
  rowBody: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  chip: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 4, backgroundColor: '#2c2f3d' },
  chipActive: { backgroundColor: '#3f6fd8' },
  chipText: { color: '#ffffff', fontSize: 12 },
  stepValue: { minWidth: 110, color: '#ffffff', fontSize: 13, textAlign: 'center' }
})
