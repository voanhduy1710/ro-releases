import { useEffect, useRef } from 'react'
import { Animated, Easing, Platform, StyleSheet } from 'react-native'

/** `normal` and `critical`: damage the party deals. `taken`: damage to a party member. `miss` shows the word. */
export type DamageKind = 'normal' | 'critical' | 'miss' | 'heal' | 'taken'

export interface DamageNumberProps {
  /** The amount; ignored for `miss`. */
  value: number
  kind: DamageKind
  /** Where the number starts, in points from the parent's top left: its centre is placed here. */
  x: number
  y: number
  /** Called when the number has faded out, so the parent can drop it. */
  onDone?: () => void
}

const LIFE_MS = 1000
const RISE = 46
/** A number is centred in a box this wide, so its position does not depend on how many digits it has. */
const BOX_WIDTH = 120

const LOOKS: Record<DamageKind, { color: string; fontSize: number; outline: string }> = {
  normal: { color: '#ffffff', fontSize: 18, outline: '#101018' },
  critical: { color: '#ffe23d', fontSize: 24, outline: '#b01818' },
  miss: { color: '#e8e8f4', fontSize: 15, outline: '#4a2a8a' },
  heal: { color: '#5dff7a', fontSize: 18, outline: '#0c3a16' },
  taken: { color: '#ff4a4a', fontSize: 18, outline: '#3a0c0c' }
}

/**
 * A number that rises and fades over the fight scene. A critical hit also pops: it starts large and settles.
 * Drawn as text over the canvas, not inside it, so it needs no font file loaded into Skia.
 */
export function DamageNumber({ value, kind, x, y, onDone }: DamageNumberProps) {
  const progress = useRef(new Animated.Value(0)).current
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: LIFE_MS,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web'
    })
    animation.start(({ finished }) => {
      if (finished) done.current?.()
    })
    return () => animation.stop()
  }, [progress])

  const look = LOOKS[kind]
  const style = {
    left: x - BOX_WIDTH / 2,
    top: y - look.fontSize / 2,
    color: look.color,
    fontSize: look.fontSize,
    textShadowColor: look.outline,
    opacity: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
    transform: [
      // Fast at first, then slowing: written as straight pieces because the native driver cannot run an easing here.
      { translateY: progress.interpolate({ inputRange: [0, 0.25, 0.5, 1], outputRange: [0, -0.44 * RISE, -0.75 * RISE, -RISE] }) },
      { scale: kind === 'critical' ? progress.interpolate({ inputRange: [0, 0.15, 1], outputRange: [1.8, 1, 1] }) : 1 }
    ]
  }
  return <Animated.Text style={[styles.number, style]}>{kind === 'miss' ? 'Miss' : String(value)}</Animated.Text>
}

const styles = StyleSheet.create({
  number: {
    position: 'absolute',
    width: BOX_WIDTH,
    textAlign: 'center',
    fontWeight: '900',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2
  }
})
