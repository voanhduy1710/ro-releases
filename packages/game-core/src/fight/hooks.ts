import type { GameData } from '../data/game-data.ts'
import type { Rng } from '../rng.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import { tickStatusesAt } from '../statuses/engine.ts'
import type { FightStep } from './world.ts'
import { tickZonesAt } from '../skills/zones.ts'
import { expireSpheres } from '../skills/spheres.ts'

/**
 * The three places where later stages hook into a fight (contract A9). `stepEncounter` calls them at every
 * action, in this order: `tickStatuses`, `tickZones`, and - when the fighter about to act is a monster -
 * `chooseMonsterSkill`. Each may change the encounter it is given: it is the engine's working copy, never the
 * caller's.
 */

/**
 * Processes exact status expiry/tick events on every living fighter, rebuilding values only when statuses
 * start or end. Status scheduling is independent of the fighter's attack schedule.
 */
export function tickStatuses(enc: Encounter, nowMs: number, step: FightStep): void {
  tickStatusesAt(step)
  // Spirit spheres run out on their own timers (pc_spiritball_timer, pc.cpp:863-891).
  for (const fighter of enc.players) if (fighter.sphereEndsAtMs !== undefined) expireSpheres(fighter, nowMs)
  for (const fighter of enc.monsters) if (fighter.sphereEndsAtMs !== undefined) expireSpheres(fighter, nowMs)
}

/** Stage 5 Task 3: ground skills (zones) that act over time. */
export function tickZones(_enc: Encounter, _nowMs: number, step?:FightStep): void {if(step!==undefined) tickZonesAt(step)}

/**
 * Stage 5 Task 12: the monster's skill lines. Returns true when the monster used a skill in place of its normal
 * attack.
 */
export function chooseMonsterSkill(_enc: Encounter, _monster: Combatant, _rng: Rng, _data: GameData): boolean {
  return false
}
