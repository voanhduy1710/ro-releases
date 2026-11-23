import type { Encounter } from '../state/types.ts'
import type { CombatantStatus } from '../state/types.ts'

// Derived minima only; status dictionaries are immutable, so the cache cannot change a game's outcome.
const minima=new WeakMap<Record<string,CombatantStatus>,number>()

/** Independent of attack scheduling: incapacitated sides still have expiry/tick events to wake them. */
export function nextStatusAt(enc: Encounter): number {
  let next = Infinity
  for (const side of [enc.players,enc.monsters]) for (const fighter of side) {
    if (fighter.hp <= 0) continue
    let due=minima.get(fighter.statuses)
    if(due===undefined){
      due=Infinity
      for(const status of Object.values(fighter.statuses)) due=Math.min(due,status.endsAtMs,status.nextTickAtMs ?? Infinity)
      minima.set(fighter.statuses,due)
    }
    next=Math.min(next,due)
  }
  return next === Infinity ? next : Math.max(enc.nowMs,next)
}
