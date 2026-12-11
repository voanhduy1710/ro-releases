import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Animated, Platform, View, type StyleProp, type ViewStyle } from 'react-native'
import { motion, spacing } from './theme.ts'
import { useVisualPreferences } from './preferences.ts'

/* Both components split on Reduce animations at the top, so the reduced path never creates an Animated value or
 * starts a timing. Only transform and opacity animate (cheap on web); no loops. */

function Fade({ on, style }: { on: boolean; style: StyleProp<ViewStyle> }) {
  const value = useRef(new Animated.Value(on ? 1 : 0)).current
  const last = useRef(on)
  useLayoutEffect(() => {
    if (last.current === on) return
    last.current = on
    const run = Animated.timing(value, { toValue: on ? 1 : 0, duration: motion.fadeMs, useNativeDriver: Platform.OS !== 'web' })
    run.start()
    return () => run.stop()
  }, [on, value])
  return <Animated.View pointerEvents="none" style={[style, { opacity: value }]} />
}

/** A decorative active-tab indicator: fades in and out over `motion.fadeMs`; switches at once when reduced. */
export function FadeMark({ on, style }: { on: boolean; style: StyleProp<ViewStyle> }) {
  const visuals = useVisualPreferences()
  const reduceAnimations = visuals.reduceAnimations || visuals.loaded === false
  if (reduceAnimations) return <View pointerEvents="none" style={[style, { opacity: on ? 1 : 0 }]} />
  return <Fade on={on} style={style} />
}

function Slide({ token, children }: { token: string; children: ReactNode }) {
  const shift = useRef(new Animated.Value(0)).current
  const last = useRef(token)
  useLayoutEffect(() => {
    if (last.current === token) return
    last.current = token
    shift.setValue(spacing.lg)
    const run = Animated.timing(shift, { toValue: 0, duration: motion.fadeMs, useNativeDriver: Platform.OS !== 'web' })
    run.start()
    return () => run.stop()
  }, [token, shift])
  return <Animated.View style={{ transform: [{ translateX: shift }] }}>{children}</Animated.View>
}

/** Slides its content in from the right when `token` changes (never on first render); plain when reduced. */
export function SlideOnChange({ token, children }: { token: string; children: ReactNode }) {
  const visuals = useVisualPreferences()
  const reduceAnimations = visuals.reduceAnimations || visuals.loaded === false
  return reduceAnimations ? <View>{children}</View> : <Slide token={token}>{children}</Slide>
}
