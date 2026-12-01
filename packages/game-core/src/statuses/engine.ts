import type { GameData } from '../data/game-data.ts'
import type { Combatant } from '../state/types.ts'
import type { FightStep } from '../fight/world.ts'
import { reportDeath } from '../fight/damage.ts'
import { endStatuses, startStatus } from '../fight/status-changes.ts'
import { hasStatusHandler, statusHandler, statusEntry, statusTickMs } from './registry.ts'
import type { StatusEndReason } from './registry.ts'
import { statusImmune, statusResist } from './resistance.ts'
import type { ResistanceOptions } from './resistance.ts'
import './ailments.ts'
import './stealth.ts'
import { nextStatusAt } from './due.ts'

export type ApplyStatusOptions = ResistanceOptions & {
  source: Combatant
  level: number
  durationMs: number
  ratePer10000: number
  vals?: number[]
}

export const hasStatus = (fighter: Combatant, name: string): boolean => statusEntry(fighter.statuses,name)!==undefined
export function statusBlocks(fighter: Combatant, data: GameData, state: string): boolean {
  return Object.keys(fighter.statuses).some((name)=>data.status(name)?.states.includes(state) === true||statusHandler(name)?.blocks?.(fighter.statuses[name]!,state)===true)
}

/**
 * status_get_sc_def (status.cpp:9636-9647): a status-immune target (Hermode, Golden Thief Bug) takes no status from a
 * magic skill aimed at it, cast on the ground or used as support, nor from a magic self skill of someone else.
 * Pre-renewal has no IgnoreGtb skills.
 */
function blockedByMagicImmunity(step: FightStep, source: Combatant, target: Combatant): boolean {
  const skillId = step.skillIds?.get(source.id)
  if (skillId === undefined || !statusImmune(target)) return false
  const skill = step.data.skill(skillId)
  if (skill === undefined || skill.type !== 'Magic') return false
  return skill.targetType === 'Attack' || skill.targetType === 'Ground' || skill.targetType === 'Support' ||
    (skill.targetType === 'Self' && source !== target)
}

/**
 * True when the monster can never get a status with these flags: a status-immune monster refuses `BossResist`, an
 * MVP refuses `MvpResist` (the first refusals of `applyStatus`). Also read by the mercenary's turn (batch L-3).
 */
export function bossRefuses(data: GameData, target: Combatant, flags: readonly string[]): boolean {
  const mob = target.kind === 'monster' && target.mobId !== null ? data.mob(target.mobId) : undefined
  return (mob?.immunities.statusEffects === true && flags.includes('BossResist')) || (mob?.isMvp === true && flags.includes('MvpResist'))
}

/** Reference status_change_start: database immune/fail/cure lists precede allocation and stat rebuilding. */
export function applyStatus(step: FightStep, target: Combatant, name: string, options: ApplyStatusOptions): boolean {
  const definition = step.data.status(name)
  if (target.hp <= 0 || definition === undefined || !hasStatusHandler(name)) return false
  if (bossRefuses(step.data, target, definition.flags)) return false
  const cured = definition.endReturn.filter((other)=>hasStatus(target,other))
  if (cured.length > 0) { endStatuses(step,target,cured); return true }
  if (definition.fail.some((other)=>hasStatus(target,other))) return false
  if (blockedByMagicImmunity(step, options.source, target)) return false
  const result = statusResist(options.source,target,name,options.ratePer10000,options.durationMs,{
    ...options,minRate:definition.minRate,minDurationMs:definition.minDuration
  })
  if (result.ratePer10000 <= 0 || result.durationMs <= 0) return false
  if (result.ratePer10000 < 10000 && !step.rng.chance(result.ratePer10000)) return false
  // Undead cannot be frozen/petrified (status.cpp:10238-10248); no-rate-defense does not bypass immunity.
  if ((name === 'Freeze' || name === 'StoneWait' || name === 'Stone') && (target.race === 'Undead' || target.element === 'Undead')) return false
  if (definition.opt1 !== null) {
    const old = Object.keys(target.statuses).filter((other)=>step.data.status(other)?.opt1 != null)
    endStatuses(step,target,old,'replaced')
  }
  endStatuses(step,target,definition.endOnStart)
  if (hasStatus(target,name)) endStatuses(step,target,[name],'replaced')
  const handler=statusHandler(name)!
  const status = {
    level:options.level,endsAtMs:Math.min(Number.MAX_SAFE_INTEGER,step.atMs+result.durationMs),
    sourceId:options.source.id,vals:[...(options.vals ?? [])],
    nextTickAtMs:null as number|null
  }
  const vals=handler.start?.({step,self:target,name,status})
  if (vals !== undefined) status.vals=[...vals]
  const interval=statusTickMs(handler,status)
  status.nextTickAtMs=interval===null?null:step.atMs+interval
  startStatus(step,target,name,status)
  if(statusBlocks(target,step.data,'NoCast') && hasStatus(target,'Dancing')) endStatuses(step,target,['Dancing'])
  if (statusBlocks(target,step.data,'NoCast') && target.casting !== undefined) {
    const skillId=target.casting.skillId
    delete target.casting
    step.events?.push({kind:'castCancel',atMs:step.atMs,partyId:step.partyId,sourceId:target.id,skillId})
  }
  return true
}

export function endStatus(step: FightStep, target: Combatant, name: string, reason: StatusEndReason): void {
  endStatuses(step,target,[name],reason)
}

/** Each scheduled status event is visited at its own game time; no wall clock and no per-call tick reset. */
export function tickStatusesAt(step: FightStep): void {
  if(nextStatusAt(step.enc)>step.atMs) return
  for (const side of [step.enc.players,step.enc.monsters]) for (const self of side) {
    if (self.hp <= 0) continue
    for (const [name,status] of Object.entries(self.statuses)) {
      if (self.statuses[name] !== status) continue
      const handler=statusHandler(name)
      const due=status.nextTickAtMs
      const interval=handler===undefined?null:statusTickMs(handler,status)
      if (handler!==undefined && interval!==null && due != null && due <= step.atMs && due <= status.endsAtMs) {
        // Replace before invoking a hook, so a caller's saved encounter never shares a mutated status entry.
        self.statuses={...self.statuses,[name]:{...status,nextTickAtMs:step.atMs+interval}}
        handler.tick?.({step,self,name,status:self.statuses[name]!})
        if (self.hp <= 0) { reportDeath(step,self); break }
      }
      if (self.statuses[name]?.endsAtMs !== undefined && self.statuses[name]!.endsAtMs <= step.atMs) endStatuses(step,self,[name],'expired')
    }
  }
}
