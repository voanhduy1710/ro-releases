/** Display-only times, all on the sprite clock. No game time or simulation decisions. */
export interface MotionTiming {
  startedAtMs: number
  attackAtMs: number
  returnAtMs: number
  untilMs: number
}

export interface SpriteMotion extends MotionTiming {
  fromX: number
  fromY: number
  targetX: number
  targetY: number
}

export function approachAt(motion: MotionTiming, nowMs: number): number {
  'worklet'
  if (nowMs <= motion.startedAtMs) return 0
  if (nowMs < motion.attackAtMs) return (nowMs - motion.startedAtMs) / (motion.attackAtMs - motion.startedAtMs)
  if (nowMs <= motion.returnAtMs) return 1
  if (nowMs < motion.untilMs) return 1 - (nowMs - motion.returnAtMs) / (motion.untilMs - motion.returnAtMs)
  return 0
}

/** Interpolate from the interrupted position, to the target, then home. */
export function coordinateAt(home: number, from: number, target: number, motion: MotionTiming, nowMs: number): number {
  'worklet'
  if (nowMs < motion.attackAtMs) {
    const progress = Math.max(0, Math.min(1, (nowMs - motion.startedAtMs) / Math.max(1, motion.attackAtMs - motion.startedAtMs)))
    return from + (target - from) * progress
  }
  return home + (target - home) * approachAt(motion, nowMs)
}

/** A cyclic offset for a pair of ground tiles; bounded even after a long session. */
export function travelOffset(nowMs: number, tileWidth: number): number {
  'worklet'
  return ((nowMs * 0.035) % tileWidth + tileWidth) % tileWidth
}

export function barFraction(value: number, maximum: number): number {
  return maximum > 0 ? Math.max(0, Math.min(1, value / maximum)) : 0
}

export function hpColor(fraction: number): string {
  return fraction <= 0.25 ? '#ed4949' : fraction <= 0.5 ? '#eed34c' : '#53cf62'
}

export function knockbackAt(startedAtMs: number, nowMs: number, heavy: boolean): number {
  'worklet'
  const elapsed = nowMs - startedAtMs
  return heavy && elapsed > 0 && elapsed < 240 ? Math.sin(elapsed / 240 * Math.PI) * 7 : 0
}
