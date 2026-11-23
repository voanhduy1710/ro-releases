/** The values the rate steppers walk through, in percent of the real game's rate. The engine accepts 0 to 100,000; 0 is left out on purpose (a game that earns nothing). */
export const RATE_STEPS: readonly number[] = [1, 10, 25, 50, 100, 150, 200, 300, 500, 1000, 2000, 5000, 10000, 100000]

/** The step after (`direction` 1) or before (-1) `current`; `current` itself when it is already the end of the ladder. */
export function stepRate(current: number, direction: 1 | -1): number {
  if (direction === 1) return RATE_STEPS.find((step) => step > current) ?? current
  return [...RATE_STEPS].reverse().find((step) => step < current) ?? current
}

/** "×1" for 100%, "×2.5" for 250%, "×0.1" for 10%. */
export function rateText(percent: number): string {
  return `×${Number((percent / 100).toFixed(2))}`
}
