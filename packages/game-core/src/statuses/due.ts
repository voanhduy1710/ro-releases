import type { Combatant, Encounter } from '../state/types.ts'
import type { CombatantStatus } from '../state/types.ts'

// Derived minima only; status dictionaries are immutable, so the cache cannot change a game's outcome.
const minima=new WeakMap<Record<string,CombatantStatus>,number>()

/** Independent of attack scheduling: incapacitated sides still have expiry/tick events to wake them. */
export function nextStatusAt(enc: Encounter): number {
  const next = Math.min(sideDue(enc.players), sideDue(enc.monsters))
  return next === Infinity ? next : Math.max(enc.nowMs,next)
}

/** The soonest status end or tick on one side's living fighters (a fighter without statuses costs one empty for-in). */
function sideDue(side: readonly Combatant[]): number {
  let next = Infinity
  for (const fighter of side) {
    if (fighter.hp <= 0) continue
    let any = false
    for (const _name in fighter.statuses) { any = true; break }
    if (!any) continue
    let due=minima.get(fighter.statuses)
    if(due===undefined){
      due=Infinity
      for(const status of Object.values(fighter.statuses)) due=Math.min(due,status.endsAtMs,status.nextTickAtMs ?? Infinity)
      minima.set(fighter.statuses,due)
    }
    if (due < next) next = due
  }
  return next
}
