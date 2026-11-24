import { monsterCombatant } from '../combat/monster.ts'
import type { Combatant, CombatantStatus } from '../state/types.ts'
import { applyStatusesToFighter, statusHandler, statusEntry } from '../statuses/registry.ts'
import type { StatusEndReason } from '../statuses/registry.ts'
import { firstActionAt } from './schedule.ts'
import { canAttack, countAttackers } from './targeting.ts'
import type { FightStep } from './world.ts'

/**
 * Starting and ending statuses inside a fight. A fighter's numbers are final values, so every change of its
 * statuses is followed by working the fighter out again: a player from its character (through the world), a
 * monster from the monster data plus what its statuses do.
 */

/** Puts a status on a fighter (renewing it if it is already there) and reports it. */
export function startStatus(step: FightStep, fighter: Combatant, name: string, status: CombatantStatus): void {
  const active:CombatantStatus={sourceId:null,vals:[],nextTickAtMs:null,...status}
  fighter.statuses = { ...fighter.statuses, [name]: active }
  refit(step, fighter)
  statusHandler(name)?.started?.({step,self:fighter,name,status:active})
  step.events?.push({
    kind: 'statusStart',
    atMs: step.atMs,
    partyId: step.partyId,
    id: fighter.id,
    status: name,
    level: status.level,
    endsAtMs: status.endsAtMs
  })
}

/** Takes statuses off a fighter and reports each. Names the fighter is not under are ignored. */
export function endStatuses(step: FightStep, fighter: Combatant, names: readonly string[], reason:StatusEndReason='removed'): void {
  if(names.length===0 || !names.some(name=>statusEntry(fighter.statuses,name)!==undefined)) return
  const left = { ...fighter.statuses }
  let ended = false
  const removed: [string,CombatantStatus][]=[]
  for (const requested of names) {
    const name=Object.hasOwn(left,requested)?requested:Object.keys(left).find((key)=>key.toLowerCase()===requested.toLowerCase())
    if(name===undefined) continue
    if (left[name] === undefined) continue
    removed.push([name,left[name]!])
    delete left[name]
    ended = true
    step.events?.push({ kind: 'statusEnd', atMs: step.atMs, partyId: step.partyId, id: fighter.id, status: name })
  }
  if (!ended) return
  fighter.statuses = left
  refit(step, fighter)
  for(const [name,status] of removed){
    endStatuses(step,fighter,step.data.status(name)?.endOnEnd ?? [],reason)
    statusHandler(name)?.end?.({step,self:fighter,name,status},reason)
  }
}

/**
 * Works the fighter's numbers out again and writes them over the fighter given, keeping what belongs to the
 * fight: HP and SP (inside the new maximum), statuses, the attackers count, a cast in progress, cooldowns.
 * A player fighter without a world stays as it is, since there is no character to work it out from.
 */
export function refit(step: FightStep, fighter: Combatant): void {
  let fresh: Combatant | undefined
  if (fighter.kind === 'monster') {
    const mob = fighter.mobId === null ? undefined : step.data.mob(fighter.mobId)
    if (mob === undefined) return
    fresh = monsterCombatant(mob, fighter.id)
    fresh.statuses = fighter.statuses
    applyStatusesToFighter(fresh)
  } else {
    fresh = step.world?.rebuilt(fighter)
  }
  if (fresh === undefined) return
  overwrite(fighter, fresh)

  // A fighter that lost or regained the means to attack leaves or rejoins the schedule.
  if (fighter.hp > 0) {
    const mayCast=fighter.kind==='player' && step.world?.character(fighter.id)?.skillRules.some(r=>r.enabled!==false && r.then.kind==='skill')===true &&
      !Object.keys(fighter.statuses).some(name=>step.data.status(name)?.states.includes('NoCast'))
    if (!canAttack(fighter, step.data) && !mayCast) delete step.enc.next[fighter.id]
    else step.enc.next[fighter.id] ??= firstActionAt(fighter, step.atMs)
  }
  countAttackers(step.enc, step.data, step.atMs)
}

/**
 * Writes freshly worked-out numbers over a fighter that is in a fight, keeping the fight's own values. Changes
 * `fighter` in place, so everything holding it sees the new numbers.
 */
export function overwrite(fighter: Combatant, fresh: Combatant): void {
  const { hp, sp, statuses, attackersCount } = fighter
  // The flags a character's fighter only has in some states: gone unless the fresh numbers bring them back.
  delete fighter.outOfAmmo
  delete fighter.overweight
  Object.assign(fighter, fresh)
  fighter.hp = Math.min(hp, fresh.maxHp)
  fighter.sp = Math.min(sp, fresh.maxSp)
  fighter.statuses = statuses
  fighter.attackersCount = attackersCount
}
