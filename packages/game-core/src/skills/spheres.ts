import type {Combatant} from '../state/types.ts'

/**
 * Spirit spheres with their own timers (pc.cpp:863-965). `Combatant.spheres` stays the count; `sphereEndsAtMs` holds
 * the end times of the timed ones, soonest first (pc_addspiritball keeps `spirit_timer` sorted). A sphere without an
 * entry (an older save, a test fixture) never runs out and counts as the last to end.
 */

/** pc_addspiritball (pc.cpp:900-930): one sphere for `durationMs`; at `max` the soonest-ending one goes first. */
export function addSphere(fighter:Combatant,nowMs:number,durationMs:number,max:number):void {
  let held=fighter.spheres ?? 0
  const ends=[...(fighter.sphereEndsAtMs ?? [])]
  if(held>0&&held>=max){
    // The one in slot 0 is dropped: the soonest timed one, or an untimed one when none is timed.
    if(ends.length>0) ends.shift()
    held--
  }
  const endsAt=nowMs+durationMs
  let at=ends.findIndex(end=>endsAt<end)
  if(at<0) at=ends.length
  ends.splice(at,0,endsAt)
  fighter.spheres=held+1
  setEnds(fighter,ends)
}

/** pc_delspiritball (pc.cpp:940-965): `count` spheres go, those ending soonest first. */
export function paySpheres(fighter:Combatant,count:number):void {
  const held=fighter.spheres ?? 0
  const paid=Math.min(Math.max(count,0),held)
  fighter.spheres=held-paid
  setEnds(fighter,(fighter.sphereEndsAtMs ?? []).slice(paid))
}

/** Puts back spheres `paySpheres` took, each with the end time it had (`ends`: the timed ones; the rest untimed). */
export function restoreSpheres(fighter:Combatant,count:number,ends:readonly number[]):void {
  const held=fighter.spheres ?? 0
  const timed=[...(fighter.sphereEndsAtMs ?? []),...ends].sort((a,b)=>a-b)
  fighter.spheres=held+count
  setEnds(fighter,timed)
}

/** pc_spiritball_timer (pc.cpp:863-891): every sphere whose time is up goes. */
export function expireSpheres(fighter:Combatant,nowMs:number):void {
  const ends=fighter.sphereEndsAtMs
  if(ends===undefined||ends.length===0||ends[0]!>nowMs) return
  const gone=ends.filter(end=>end<=nowMs).length
  fighter.spheres=Math.max(0,(fighter.spheres ?? 0)-gone)
  setEnds(fighter,ends.slice(gone))
}

function setEnds(fighter:Combatant,ends:number[]):void {
  const held=fighter.spheres ?? 0
  const kept=ends.slice(0,held)
  if(kept.length===0) delete fighter.sphereEndsAtMs
  else fighter.sphereEndsAtMs=kept
}
