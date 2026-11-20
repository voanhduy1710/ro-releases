import { Image, StyleSheet, View } from 'react-native'
import { crisp } from './art.tsx'
import { Text } from './Text.tsx'
import { colors } from './theme.ts'

interface Props {
  /** Metro asset id of the 24 × 24 picture; null when the client had no art, which shows `name` instead. */
  source: number | null
  name: string
  /** Whole-number zoom of the 24 px picture (2 gives a 48 px picture in a 50 px box). */
  scale?: number | undefined
  /** Small text in the corner, such as "×12". */
  badge?: string | undefined
  dimmed?: boolean | undefined
}

/** The box that holds an item or skill icon. With no art it shows a grey box with the name, so a gap is never silent. */
export function IconBox({ source, name, scale = 2, badge, dimmed = false }: Props) {
  const side = 24 * scale + 2
  return (
    <View style={[styles.box, { width: side, height: side }, source === null && styles.missing, dimmed && { opacity: 0.45 }]}>
      {source !== null ? (
        <Image source={source} resizeMode="stretch" fadeDuration={0} accessibilityLabel={name} style={[{ width: 24 * scale, height: 24 * scale }, crisp]} />
      ) : (
        <Text kind="small" tone="muted" numberOfLines={3} style={styles.missingText}>
          {name}
        </Text>
      )}
      {badge ? (
        <View style={styles.badge}>
          <Text kind="small" style={styles.badgeText}>
            {badge}
          </Text>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.iconBox, borderWidth: 1, borderColor: colors.iconBoxBorder },
  missing: { backgroundColor: colors.placeholder, borderStyle: 'dashed' },
  missingText: { fontSize: 10, lineHeight: 12, textAlign: 'center' },
  badge: { position: 'absolute', right: 0, bottom: 0, paddingHorizontal: 2, backgroundColor: 'rgba(255,255,255,0.85)' },
  badgeText: { fontSize: 11, lineHeight: 13, fontWeight: '700' }
})
