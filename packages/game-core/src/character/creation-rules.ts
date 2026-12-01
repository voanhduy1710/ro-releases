import { STATS, type Stats } from '@ro-idle/game-data'
import type { GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { START_STAT_POINTS } from './create.ts'
import { MAX_STAT, pointsSpent, statRaiseCost } from './stat-points.ts'

/** Owner 2026-12-01: first character free; further characters require an existing base level 30 character. */
export function creationProblem(state: Pick<GameState, 'characters' | 'account'>): string | null {
  const characters = Object.values(state.characters)
  if (characters.length >= state.account.slots) return `All ${state.account.slots} character slots are used.`
  if (characters.length > 0 && !characters.some((character) => character.baseLevel >= tuning.extraCharacterBaseLevel)) {
    return `Reach base level ${tuning.extraCharacterBaseLevel} with a character first.`
  }
  return null
}

/**
 * Owner 2026-12-01: allocate the modern creation grant by hand. char.cpp:1459-1460,2811 grants 48 points;
 * the pre-2012 1–9/paired-30 rules (1437-1458) do not apply. Use normal Pre-Renewal stat costs/cap
 * (pc.cpp:8803, conf/battle/player.conf:114), with every stat starting at 1.
 */
export function startingStatsProblem(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'Choose all six starting stats.'
  const stats = value as Stats
  if (STATS.some((stat) => !Number.isInteger(stats[stat]) || stats[stat] < 1 || stats[stat] > MAX_STAT)) {
    return `Starting stats must be whole numbers from 1 to ${MAX_STAT}.`
  }
  const left = START_STAT_POINTS - pointsSpent(stats)
  if (left < 0) return `Only ${START_STAT_POINTS} starting points are available.`
  // Every point that can still buy a raise must be spent. A remainder no raise can use (1 point once every stat costs
  // 2 or more) is kept as unspent stat points, as rAthena keeps any unspent grant (char.cpp:1460).
  if (STATS.some((stat) => stats[stat] < MAX_STAT && statRaiseCost(stats[stat]) <= left)) return `Spend the remaining ${left} starting points.`
  return null
}

/** The validated hand allocation as a character's stats and its unusable remainder (see startingStatsProblem). */
export function startingAllocation(stats: Stats): { stats: Stats; statPoints: number } {
  const copy = Object.fromEntries(STATS.map((stat) => [stat, stats[stat]])) as Stats
  return { stats: copy, statPoints: START_STAT_POINTS - pointsSpent(copy) }
}
