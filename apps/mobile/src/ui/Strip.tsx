import { Pressable, StyleSheet, View } from 'react-native'
import { isDevBuild } from '../platform/build-kind.ts'
import { Button } from './Button.tsx'
import { SlideOnChange } from './motion.tsx'
import { Text } from './Text.tsx'
import { colors, minTouch, radius, spacing } from './theme.ts'

type Tone = 'info' | 'warn' | 'bad' | 'good'

export interface StripAction {
  label: string
  onPress: () => void
  testID?: string
}

interface Props {
  tone: Tone
  text: string
  detail?: string
  actions?: StripAction[]
  onPress?: () => void
  testID?: string
}

const toneBg = { info: colors.infoBg, warn: colors.warnBg, bad: colors.badBg, good: colors.goodBg } as const
const toneBar = { info: colors.link, warn: colors.warn, bad: colors.bad, good: colors.good } as const

/** One flat status line: tone bar, text that wraps, at most two actions. */
export function Strip({ tone, text, detail, actions: given = [], onPress, testID }: Props) {
  // A third action is a caller's mistake: loud while developing, quietly dropped for players.
  if (given.length > 2 && isDevBuild()) throw new Error(`Strip takes at most 2 actions, got ${given.length}`)
  const actions = given.slice(0, 2)
  const body = (
    <View style={styles.textBox}>
      <SlideOnChange token={`${text}|${detail ?? ''}`}>
        <Text kind="label" numberOfLines={3}>{text}</Text>
        {detail ? <Text kind="small" tone="muted" numberOfLines={2}>{detail}</Text> : null}
      </SlideOnChange>
    </View>
  )
  return (
    <View testID={onPress ? undefined : testID} style={[styles.strip, { backgroundColor: toneBg[tone] }]}>
      <View style={[styles.bar, { backgroundColor: toneBar[tone] }]} />
      {onPress ? (
        <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={detail ? `${text}. ${detail}` : text} onPress={onPress} style={styles.press}>
          {body}
        </Pressable>
      ) : (
        <View style={styles.press}>{body}</View>
      )}
      {actions.length > 0 ? (
        <View style={styles.actions}>
          {actions.map((a, index) => <Button key={a.testID ?? index} label={a.label} onPress={a.onPress} {...(a.testID ? { testID: a.testID } : {})} />)}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  strip: {
    minHeight: minTouch,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.card,
    overflow: 'hidden'
  },
  bar: { alignSelf: 'stretch', width: 4 },
  press: { flex: 1, minHeight: minTouch, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  textBox: { flexShrink: 1 },
  actions: { flexDirection: 'row', gap: spacing.md, paddingRight: spacing.sm }
})
