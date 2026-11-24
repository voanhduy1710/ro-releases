import type {Combatant} from '../state/types.ts'
import type {FightStep} from '../fight/world.ts'
import {statusEntry,type StatusContext} from './registry.ts'
import {startStatus,endStatuses} from '../fight/status-changes.ts'
import {skillLevel} from '../skills/level.ts'

const PROTECTIONS=['AutoGuard','Defender','ReflectShield','Endure'] as const
const IDS={AutoGuard:249,Defender:257,ReflectShield:252,Endure:8}

export function inheritProtection(step:FightStep,protector:Combatant,target:Combatant,name:typeof PROTECTIONS[number]):void {
  const active=statusEntry(protector.statuses,name)?.[1]
  if(active===undefined)return
  startStatus(step,target,name,{...active,sourceId:protector.id,
    endsAtMs:step.atMs+(skillLevel(step.data.skill(IDS[name])?.duration1,active.level) ?? 0),
    vals:name==='ReflectShield'?[active.vals?.[0] ?? 10+3*active.level,1]:[...(active.vals ?? [])],
    ...(name==='Endure'&&active.vals?.[0]!==1?{hitsLeft:7}:{})})
}

// ref: status.cpp:11293-11328,11471-11478,13566 onward; protection changes propagate to devoted players.
export function protectionStarted(ctx:StatusContext):void {
  if(ctx.status.sourceId!==ctx.self.id)return
  for(const target of ctx.step.enc.players)if(statusEntry(target.statuses,'Devotion')?.[1].sourceId===ctx.self.id)
    inheritProtection(ctx.step,ctx.self,target,ctx.name as typeof PROTECTIONS[number])
}
export function protectionEnded(ctx:StatusContext):void {
  if(ctx.status.sourceId!==ctx.self.id)return
  for(const target of ctx.step.enc.players)if(statusEntry(target.statuses,ctx.name)?.[1].sourceId===ctx.self.id&&target!==ctx.self)endStatuses(ctx.step,target,[ctx.name])
}
export function inheritAll(step:FightStep,protector:Combatant,target:Combatant):void {for(const name of PROTECTIONS)inheritProtection(step,protector,target,name)}
export function removeInherited(ctx:StatusContext):void {
  endStatuses(ctx.step,ctx.self,PROTECTIONS.filter(name=>statusEntry(ctx.self.statuses,name)?.[1].sourceId===ctx.status.sourceId))
}
export function endDevotionsFrom(step:FightStep,sourceId:string):void {
  for(const target of step.enc.players)if(statusEntry(target.statuses,'Devotion')?.[1].sourceId===sourceId)endStatuses(step,target,['Devotion'])
}
