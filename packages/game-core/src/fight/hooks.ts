import type { GameData } from '../data/game-data.ts'
import type { Rng } from '../rng.ts'
import type { Combatant, Encounter } from '../state/types.ts'

/**
 * The three places where later stages hook into a fight (contract A9). `stepEncounter` calls them at every
 * action, in this order: `tickStatuses`, `tickZones`, and - when the fighter about to act is a monster -
 * `chooseMonsterSkill`. They do nothing in stage 2. Each may change the encounter it is given: it is the
 * engine's working copy, never the caller's.
 */

/** Stage 3 Task 6 / stage 5 Task 1: end statuses that have run out by `nowMs`, apply their ticks. */
export function tickStatuses(_enc: Encounter, _nowMs: number): void {}

/** Stage 5 Task 3: ground skills (zones) that act over time. */
export function tickZones(_enc: Encounter, _nowMs: number): void {}

/**
 * Stage 5 Task 12: the monster's skill lines. Returns true when the monster used a skill in place of its normal
 * attack.
 */
export function chooseMonsterSkill(_enc: Encounter, _monster: Combatant, _rng: Rng, _data: GameData): boolean {
  return false
}
