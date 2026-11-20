import type { Character, Party } from '../state/types.ts'
import { tuning } from '../tuning.ts'

/** Small questions about a party and its members that the engine and the commands both ask. */

/**
 * The map a party has reached by `nowMs`: its location, or for a travelling party the last map of its route it
 * has passed (its location until the first one). A route is walked at one map per `tuning.travelMsPerMap`.
 */
export function placeOf(party: Party, nowMs: number): string {
  if (party.activity.kind !== 'travelling') return party.location
  const { route, arriveAtMs } = party.activity
  const mapsLeft = Math.ceil(Math.max(arriveAtMs - nowMs, 0) / tuning.travelMsPerMap)
  return route[route.length - mapsLeft - 1] ?? party.location
}

/** Item ids on the character's restock list that it should carry and has none of, in list order. */
export function outOfStock(character: Character): number[] {
  const missing: number[] = []
  for (const rule of character.restock) {
    if (rule.amount > 0 && (character.carried[rule.itemId] ?? 0) <= 0) missing.push(rule.itemId)
  }
  return missing
}
