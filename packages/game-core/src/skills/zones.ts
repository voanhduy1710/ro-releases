import {skillLevel} from './level.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import type { FightStep } from '../fight/world.ts'
import type { SkillContext } from './registry.ts'
import type { IncomingHit } from '../statuses/registry.ts'
import { rowOf, type Row } from './area.ts'
import { tuning } from '../tuning.ts'
import {runSkillHandler,skillDisabled} from './failure.ts'

export type Zone={
  id:string;skillId:number;level:number;ownerId:string;side:'monsters'|'party'|'both'
  covers:'all'|'row'|'one';targetId:string|null;row:Row|null
  endsAtMs:number;tickMs:number|null;nextTickAtMs:number|null;hitsLeft:number|null
  vals?:number[]
  enteredIds?:string[]
}
export type ZoneContext=SkillContext & {zone:Readonly<Zone>}
export type ZoneHandler={tick?(ctx:ZoneContext):void;onEnter?(ctx:ZoneContext,target:Combatant):void;end?(ctx:ZoneContext,reason:'expired'|'used'|'removed'):void;onHit?(ctx:ZoneContext,target:Combatant,hit:IncomingHit):IncomingHit}
const handlers=new Map<number,ZoneHandler>()
export function registerZone(skillId:number,handler:ZoneHandler):void {handlers.set(skillId,handler)}

/** ref: skill.cpp:12120-12157; NoOverlap uses skill id, rather than group id, for each target's interval. */
export function allowUnitHit(ctx:Pick<SkillContext,'skill'|'nowMs'>,target:Combatant):boolean {
  const interval=ctx.skill.unit?.intervalMs ?? 0
  if(!ctx.skill.unit?.flags.includes('NoOverlap')||interval<=0)return true
  if((target.unitHitAt?.[ctx.skill.id] ?? 0)>ctx.nowMs)return false
  target.unitHitAt={...target.unitHitAt,[ctx.skill.id]:ctx.nowMs+interval}
  return true
}

export function zonesCovering(enc:Encounter,fighter:Combatant):Zone[] {
  const side=enc.players.includes(fighter)?'party':'monsters'
  return (enc.zones ?? []).filter(z=>z.endsAtMs>enc.nowMs && (z.side===side||z.side==='both') &&
    (z.covers==='all'||(z.covers==='one'?z.targetId===fighter.id:z.row===rowOf(fighter))))
}

function name(step:FightStep,zone:Zone):string|undefined {return step.data.skill(zone.skillId)?.aegisName}
export function placeZone(step:FightStep,input:Omit<Zone,'id'>):Zone|null {
  const skill=step.data.skill(input.skillId)
  if(skill===undefined || skillDisabled(step.enc,input.skillId) || input.endsAtMs<=step.atMs || (input.tickMs!==null&&input.tickMs<=0)) return null
  const active=(step.enc.zones ?? []).filter(z=>z.endsAtMs>step.atMs)
  const land=skill.aegisName==='SA_LANDPROTECTOR'
  if(!land && skill.unit!==null && active.some(z=>name(step,z)==='SA_LANDPROTECTOR')) return null
  const cap=skillLevel(skill.activeInstances,input.level) ?? 0
  if(cap>0 && active.filter(z=>z.ownerId===input.ownerId&&z.skillId===input.skillId).length>=cap) return null
  // Reference skill.cpp:6103 and battle.cpp:1440: Pneuma and Safety Wall do not cover the same cell.
  if(skill.aegisName==='AL_PNEUMA'||skill.aegisName==='MG_SAFETYWALL'){
    const opposite=skill.aegisName==='AL_PNEUMA'?'MG_SAFETYWALL':'AL_PNEUMA'
    if([...step.enc.players,...step.enc.monsters].some(f=>covers(input,step.enc,f) && zonesCovering(step.enc,f).some(z=>name(step,z)===opposite))) return null
  }
  if(land) for(const zone of [...(step.enc.zones ?? [])]) if(step.data.skill(zone.skillId)?.unit!==null)removeZone(step,zone.id,'removed')
  let serial=(step.enc.zoneSerial ?? 0)+1
  while((step.enc.zones ?? []).some(z=>z.id===`z${serial}`)) serial++
  step.enc.zoneSerial=serial
  const zone:Zone={...input,id:`z${serial}`,...(input.vals===undefined?{}:{vals:[...input.vals]})}
  step.enc.zones=[...(step.enc.zones ?? []),zone]
  step.events?.push({kind:'zonePlaced',atMs:step.atMs,partyId:step.partyId,zoneId:zone.id,skillId:zone.skillId,ownerId:zone.ownerId,endsAtMs:zone.endsAtMs})
  enterZone(step,zone)
  return zone
}

function covers(zone:Omit<Zone,'id'>,enc:Encounter,fighter:Combatant):boolean {
  const side=enc.players.includes(fighter)?'party':'monsters'
  return (zone.side===side||zone.side==='both') && (zone.covers==='all'||(zone.covers==='one'?zone.targetId===fighter.id:zone.row===rowOf(fighter)))
}

export function removeZone(step:FightStep,id:string,reason:'expired'|'used'|'removed'):void {
  const zone=step.enc.zones?.find(z=>z.id===id)
  if(zone===undefined) return
  step.enc.zones=step.enc.zones!.filter(z=>z.id!==id)
  step.events?.push({kind:'zoneEnded',atMs:step.atMs,partyId:step.partyId,zoneId:id,skillId:zone.skillId,reason})
  const ctx=context(step,zone)
  if(ctx!==null) runSkillHandler(step,zone.skillId,()=>handlers.get(zone.skillId)?.end?.(ctx,reason))
}

export function updateZone(enc:Encounter,id:string,changes:Partial<Omit<Zone,'id'>>):void {
  enc.zones=(enc.zones ?? []).map(z=>z.id===id?{...z,...changes}:z)
}

export function nextZoneAt(enc:Encounter):number {
  let next=Infinity
  for(const z of enc.zones ?? []) next=Math.min(next,z.endsAtMs,z.nextTickAtMs ?? Infinity)
  return next===Infinity?next:Math.max(enc.nowMs,next)
}

function context(step:FightStep,zone:Zone):ZoneContext|null {
  const caster=[...step.enc.players,...step.enc.monsters].find(f=>f.id===zone.ownerId)
  const skill=step.data.skill(zone.skillId)
  if(caster===undefined||skill===undefined) return null
  const target=[...step.enc.players,...step.enc.monsters].find(f=>f.id===zone.targetId) ?? null
  return {step,enc:step.enc,data:step.data,rng:step.rng,caster,target,skill,level:zone.level,nowMs:step.atMs,emit:e=>step.events?.push(e),zone}
}

function enterZone(step:FightStep,zone:Zone):void {
  const handler=handlers.get(zone.skillId)
  if(handler?.onEnter===undefined || zone.endsAtMs<=step.atMs) return
  const ctx=context(step,zone)
  if(ctx===null) return
  const members=[...step.enc.players,...step.enc.monsters].filter(f=>f.hp>0 && covers(zone,step.enc,f))
  updateZone(step.enc,zone.id,{enteredIds:members.map(f=>f.id)})
  for(const member of members) if(!zone.enteredIds?.includes(member.id)) runSkillHandler(step,zone.skillId,()=>handler.onEnter!(ctx,member))
}

export function tickZonesAt(step:FightStep):void {
  for(const zone of [...(step.enc.zones ?? [])]) enterZone(step,zone)
  if(nextZoneAt(step.enc)>step.atMs) return
  for(const zone of [...(step.enc.zones ?? [])]){
    if(!step.enc.zones?.some(z=>z.id===zone.id)) continue
    if(zone.nextTickAtMs!==null && zone.nextTickAtMs<=step.atMs && zone.nextTickAtMs<=zone.endsAtMs){
      updateZone(step.enc,zone.id,{nextTickAtMs:zone.tickMs===null?null:step.atMs+zone.tickMs})
      const ctx=context(step,zone)
      if(ctx!==null) runSkillHandler(step,zone.skillId,()=>handlers.get(zone.skillId)?.tick?.(ctx))
    }
    if(zone.endsAtMs<=step.atMs) removeZone(step,zone.id,'expired')
  }
}

/** Final pre-renewal cell protections: Safety Wall short/nonmagic, Pneuma long/nonmagic. */
export function zoneHit(step:FightStep,target:Combatant,hit:IncomingHit):IncomingHit {
  if(hit.amount<=0 || hit.blocked || (step.enc.zones?.length ?? 0)===0) return hit
  for(const zone of zonesCovering(step.enc,target)){
    const skillName=name(step,zone)
    if(hit.kind!=='magic' && ((skillName==='MG_SAFETYWALL'&&!hit.ranged)||(skillName==='AL_PNEUMA'&&hit.ranged))){
      if(skillName==='MG_SAFETYWALL' && zone.hitsLeft!==null){
        if(zone.hitsLeft<=1) removeZone(step,zone.id,'used')
        else updateZone(step.enc,zone.id,{hitsLeft:zone.hitsLeft-1})
      }
      return {...hit,amount:0,blocked:true}
    }
    const ctx=context(step,zone)
    if(ctx!==null) hit=runSkillHandler(step,zone.skillId,()=>handlers.get(zone.skillId)?.onHit?.(ctx,target,hit)) ?? hit
  }
  return hit
}

/** Plan default: displacement is walk-time delay for melee, with reference immunity. */
export function knockBack(step:FightStep,target:Combatant,cells:number):void {
  if(!tuning.knockbackIsDelay || cells<=0 || rowOf(target)==='back') return
  const mob=target.mobId===null?undefined:step.data.mob(target.mobId)
  if(mob?.immunities.knockback) return
  const delay=Math.trunc(cells)*(mob?.walkSpeed ?? tuning.playerWalkMsPerCell)
  if(delay<=0) return
  const next=step.enc.next[target.id]
  if(next!==undefined) step.enc.next[target.id]=Math.max(next,step.atMs)+delay
  if(tuning.cellCoverLostOnKnockback) for(const zone of [...zonesCovering(step.enc,target)]) if(name(step,zone)==='MG_SAFETYWALL') removeZone(step,zone.id,'removed')
  step.events?.push({kind:'knockedBack',atMs:step.atMs,partyId:step.partyId,id:target.id,cells:Math.trunc(cells),delayMs:delay})
}
