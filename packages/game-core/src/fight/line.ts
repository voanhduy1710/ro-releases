import type { Combatant } from '../state/types.ts'
import { tuning } from '../tuning.ts'

/**
 * Positions are abstract (design 6.2), so where a member stands is told by its reach alone: the cells from which
 * it fights, which is the longest reach of its rule list's enemy skills (`engageRangeCells`) or else its normal
 * attack's reach, never more than `ENGAGE_MAX_CELLS`.
 */
export function reachOf(member: Combatant): number {
  return Math.min(member.engageRangeCells ?? member.attackRangeCells, tuning.engageMaxCells)
}

/**
 * True for a member who fights from up close: its reach is `FRONT_LINE_MAX_CELLS` (3) cells or less. Monsters
 * that join a fight by themselves go for the front line first (`initialTarget`); a back-line archer or caster
 * keeps the time a monster needs to walk to it.
 */
export function isFrontLine(member: Combatant): boolean {
  return reachOf(member) <= tuning.frontLineMaxCells
}
