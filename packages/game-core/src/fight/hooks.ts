import type { GameData } from '../data/game-data.ts'
import type { Rng } from '../rng.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import { endStatuses } from './status-changes.ts'
import type { FightStep } from './world.ts'

/**
 * The three places where later stages hook into a fight (contract A9). `stepEncounter` calls them at every
 * action, in this order: `tickStatuses`, `tickZones`, and - when the fighter about to act is a monster -
 * `chooseMonsterSkill`. Each may change the encounter it is given: it is the engine's working copy, never the
 * caller's.
 */

/**
 * Ends the statuses that have run out by `nowMs` on every living fighter, which works the fighter's numbers out
 * again. A status therefore ends at the first action of the fight at or after its end time; that moment is a
 * point in game time, so it does not depend on how time is sliced. Stage 5 Task 1 adds the ticks of ailments.
 */
export function tickStatuses(enc: Encounter, nowMs: number, step: FightStep): void {
  endExpired(enc.players, nowMs, step)
  endExpired(enc.monsters, nowMs, step)
}

function endExpired(side: readonly Combatant[], nowMs: number, step: FightStep): void {
  for (const fighter of side) {
    if (fighter.hp <= 0) continue
    let over: string[] | undefined
    for (const name in fighter.statuses) {
      if ((fighter.statuses[name]?.endsAtMs ?? Infinity) <= nowMs) (over ??= []).push(name)
    }
    if (over !== undefined) endStatuses(step, fighter, over)
  }
}

/** Stage 5 Task 3: ground skills (zones) that act over time. */
export function tickZones(_enc: Encounter, _nowMs: number): void {}

/**
 * Stage 5 Task 12: the monster's skill lines. Returns true when the monster used a skill in place of its normal
 * attack.
 */
export function chooseMonsterSkill(_enc: Encounter, _monster: Combatant, _rng: Rng, _data: GameData): boolean {
  return false
}
