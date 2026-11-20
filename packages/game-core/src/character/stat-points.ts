import { STATS } from '@ro-idle/game-data'
import type { Stat, Stats } from '@ro-idle/game-data'
import type { Character, RuleError } from '../state/types.ts'
import { ruleError } from './rule-error.ts'

/** Highest value a raised stat can have: `max_parameter: 99` in reference conf/battle/player.conf:114. */
export const MAX_STAT = 99

/**
 * Stat points needed to raise a stat that is now `current` by one. Pre-Renewal formula
 * `PC_STATUS_POINT_COST(low) = 1 + (low + 9) / 10` with integer division (reference src/map/pc.cpp:8803).
 */
export function statRaiseCost(current: number): number {
  return 1 + Math.floor((current + 9) / 10)
}

/** Stat points the stats have cost so far: the sum of every single raise from 1. */
export function pointsSpent(stats: Stats): number {
  let spent = 0
  for (const stat of STATS) for (let value = 1; value < stats[stat]; value++) spent += statRaiseCost(value)
  return spent
}

/**
 * Raises one stat by one point, paying with stat points (reference pc_statusup, pc.cpp:8872). Refuses when the stat
 * is at the maximum or the character cannot pay; the input is never changed.
 */
export function raiseStat(character: Character, stat: Stat): Character | RuleError {
  const current = character.stats[stat]
  if (current >= MAX_STAT) return ruleError('stat-at-max', `${stat.toUpperCase()} is already ${MAX_STAT}`)
  const cost = statRaiseCost(current)
  if (cost > character.statPoints) {
    return ruleError('not-enough-points', `Raising ${stat.toUpperCase()} costs ${cost} points, ${character.statPoints} left`)
  }
  return {
    ...character,
    stats: { ...character.stats, [stat]: current + 1 },
    statPoints: character.statPoints - cost
  }
}
