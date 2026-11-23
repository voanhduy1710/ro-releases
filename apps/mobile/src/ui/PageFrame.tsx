import { useRouter } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ThemeProvider } from './look.tsx'
import { Text } from './Text.tsx'
import { colors, defaultLookSettings, minTouch } from './theme.ts'

interface Props {
  title: string
  /** Where "Back" goes when there is no screen to go back to (a page opened from a link). */
  fallback: string
  children: ReactNode
}

/**
 * A page opened over the tab shell (Refine, Cards, Bosses): it brings its own look settings (it sits outside the
 * tabs' theme), the phone-wide column of the tabs, and a bar with "‹ Back" and the page's title. The content fills
 * the rest and scrolls on its own.
 */
export function PageFrame({ title, fallback, children }: Props) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const back = () => {
    if (router.canGoBack()) router.back()
    else router.replace(fallback as never)
  }
  return (
    <ThemeProvider settings={defaultLookSettings}>
      <View style={[styles.outer, { backgroundColor: colors.screen.a }]}>
        <View style={[styles.column, { backgroundColor: colors.screen.b, paddingTop: insets.top }]}>
          <View style={styles.bar}>
            <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
              <Text kind="heading" tone="info">
                ‹ Back
              </Text>
            </Pressable>
            <Text kind="title" style={{ flex: 1, color: colors.navy }} numberOfLines={1}>
              {title}
            </Text>
          </View>
          {children}
        </View>
      </View>
    </ThemeProvider>
  )
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center' },
  column: { flex: 1, width: '100%', maxWidth: 480 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, minHeight: minTouch },
  back: { minHeight: minTouch, minWidth: minTouch, justifyContent: 'center', paddingHorizontal: 4 }
})
