import { StyleSheet, Text, View } from 'react-native'

export interface PlaceholderProps {
  /** The name of what should have been drawn, e.g. the monster's name. */
  label: string
  /** Box size in points; a monster-sized box by default. */
  size?: number
}

const DEFAULT_SIZE = 56

/** Stands in for a sprite the client had no art for: a dashed box with a question mark and the name under it. */
export function Placeholder({ label, size = DEFAULT_SIZE }: PlaceholderProps) {
  return (
    <View style={styles.wrap} accessibilityLabel={`${label} (no picture)`}>
      <View style={[styles.box, { width: size, height: size }]}>
        <Text style={[styles.mark, { fontSize: size * 0.5 }]}>?</Text>
      </View>
      <Text style={styles.label} numberOfLines={2}>
        {label}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', maxWidth: 96 },
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#ff6bd6',
    backgroundColor: 'rgba(40, 20, 50, 0.75)',
    borderRadius: 6
  },
  mark: { color: '#ff6bd6', fontWeight: '700' },
  label: {
    marginTop: 2,
    paddingHorizontal: 4,
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 3
  }
})
