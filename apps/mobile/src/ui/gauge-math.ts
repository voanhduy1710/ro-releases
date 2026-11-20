// How wide the coloured part of a gauge is. Pure maths so it can be tested without a screen.

/** Whole pixels of fill for `value` out of `max` on a track `trackWidth` wide.
 *  Nothing at 0 (or a broken max); otherwise at least `minFill` (the two end caps of the art), at most the track. */
export function gaugeFillWidth(value: number, max: number, trackWidth: number, minFill: number): number {
  if (!(max > 0) || !(value > 0)) return 0
  const ratio = Math.min(1, value / max)
  return Math.min(trackWidth, Math.max(minFill, Math.round(ratio * trackWidth)))
}

/** "469 / 538" for the number beside a gauge. */
export const gaugeLabel = (value: number, max: number): string => `${Math.max(0, Math.floor(value))} / ${Math.floor(max)}`
