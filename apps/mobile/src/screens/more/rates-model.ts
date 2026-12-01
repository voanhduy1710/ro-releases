import { whenText } from '../../online/online-messages.ts'

/** "×1" for 100%, "×2.5" for 250%, "×0.1" for 10%. */
export function rateText(percent: number): string {
  return `×${Number((percent / 100).toFixed(2))}`
}

/**
 * The line under the rates: who sets them and how fresh they are.
 * - `ratesFrom`: the server's `updated_at` of the rates the game uses (`settings.ratesFrom`); undefined: never got.
 * - `readAtMs` / `problem`: the last read in this run (`RatesStatus`).
 */
export function ratesNote(ratesFrom: string | undefined, readAtMs: number | null, problem: string | null, nowMs: number): string {
  const owner = 'Set by the game owner for every player.'
  const changed = ratesFrom === undefined || Number.isNaN(Date.parse(ratesFrom)) ? null : whenText(Date.parse(ratesFrom), nowMs)
  if (problem !== null) {
    return changed === null
      ? `${owner} Not read from the server yet (${problem}): the real game's rates are used.`
      : `${owner} Could not check for new rates (${problem}): the last ones, from ${changed}, are used.`
  }
  if (readAtMs !== null) return changed === null ? `${owner} The real game's rates are used.` : `${owner} Changed ${changed}.`
  return changed === null ? `${owner} The real game's rates are used.` : `${owner} Last changed ${changed}.`
}
