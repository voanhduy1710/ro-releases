import type { GameData } from '../data/game-data.ts'
import { isRateFighting } from '../background/rates.ts'
import type { Character, Party } from '../state/types.ts'
import { isTown } from './town.ts'

/** Owner 2026-12-01: city actions cannot interrupt fights or trips, including a trip passing through a town. */
export function cityAccessProblem(data: GameData, party: Party | undefined, novice?: Character): string | null {
  if (party === undefined) return novice === undefined ? 'No party' : null
  if (party.activity.kind === 'travelling') return 'Go to a town first'
  const training = novice?.job === 'Novice' && (novice.jobGoal ?? null) === null && /^new_1-[1-4]$/.test(party.location)
  if (!isTown(data, party.location) && !training) return 'Go to a town first'
  if (party.encounter !== null || isRateFighting(party)) return 'Finish the fight first'
  return null
}
