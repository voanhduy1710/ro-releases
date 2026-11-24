import type { Combatant, Encounter } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { nextStatusAt } from '../statuses/due.ts'
import { nextZoneAt } from '../skills/zones.ts'

/**
 * A fight has no fixed tick. Every fighter has the time of its next action in `Encounter.next`, and the engine
 * jumps from one action to the next. All times are game time, so a fight gives the same result however the
 * caller slices the time it hands in.
 */

/** When a fighter that starts attacking at `startMs` lands its first blow: at the end of one attack animation. */
export function firstActionAt(fighter: Combatant, startMs: number): number {
  return startMs + fighter.attackMotionMs
}

/** When the fighter acts again after acting at `atMs`. Never the same moment, so a fight cannot stand still. */
export function followingActionAt(fighter: Combatant, atMs: number): number {
  return atMs + Math.max(fighter.attackDelayMs, 1)
}

/** The moment the fight is called off. Only actions before it happen. */
export function fightEndsAt(enc: Encounter): number {
  return enc.startedAtMs + tuning.fightTimeLimitMs
}

/**
 * Id of the fighter that acts next, or null when nobody is waiting to act. Among fighters due at the same
 * moment the lowest id goes first (plain text order, so characters before monsters): that is what makes two
 * runs of one fight identical.
 */
export function nextActorId(enc: Encounter): string | null {
  let bestId: string | null = null
  let bestAt = Infinity
  for (const id in enc.next) {
    const at = enc.next[id] as number
    if (bestId === null || at < bestAt || (at === bestAt && id < bestId)) {
      bestId = id
      bestAt = at
    }
  }
  return bestId
}

/**
 * The time of the next thing that happens in the fight: its next action, its next roll for monsters wandering in
 * (`joinCheckDue`), or its time limit if that comes first.
 */
export function nextActionAt(enc: Encounter): number {
  const id = nextActorId(enc)
  const limit = fightEndsAt(enc)
  const actorAt = Math.min(id === null ? Infinity : enc.next[id] as number, nextStatusAt(enc), nextZoneAt(enc), limit)
  return Math.min(actorAt, enc.joinCheck?.atMs ?? Infinity)
}

/**
 * True when the fight's next thing is its roll for monsters wandering in (stage 4 Task 3, `Encounter.joinCheck`):
 * it is due before the time limit and no later than the next action. At the same moment the roll comes first.
 */
export function joinCheckDue(enc: Encounter): boolean {
  const check = enc.joinCheck
  if (check === undefined || check.atMs >= fightEndsAt(enc)) return false
  const id = nextActorId(enc)
  return id === null || check.atMs <= (enc.next[id] as number)
}
