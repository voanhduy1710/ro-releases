import {skillLevel} from './level.ts'
import type { Skill } from '@ro-idle/game-data'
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
/** The zone handler registered for a skill, if any (a mercenary's copy of a player skill takes it too). */
export function zoneHandler(skillId:number):ZoneHandler|undefined {return handlers.get(skillId)}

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

/** A Land Protector is down; it covers every fighter (side 'both', covers 'all'). */
function landProtected(step:FightStep):boolean {
  return (step.enc.zones ?? []).some(z=>z.endsAtMs>step.atMs&&name(step,z)==='SA_LANDPROTECTOR')
}
/**
 * Placing Land Protector deletes every unit except traps and IgnoreLandProtector units (all songs and dances), but
 * Fire Pillar goes too (skill.cpp:11223-11233).
 */
function landProtectorRemoves(skill:Skill):boolean {
  return skill.unit!==null&&(!skill.flags.includes('IsTrap')&&!skill.flags.includes('IgnoreLandProtector')||skill.aegisName==='WZ_FIREPILLAR')
}
/**
 * Under Land Protector a unit stays but does nothing: on entry unless it is a song, a trap or IgnoreLandProtector
 * (skill_unit_onplace, skill.cpp:12180), on its timer when it is a magic skill (skill_unit_onplace_timer, :6381).
 */
function stoppedByLand(step:FightStep,zone:Zone,on:'enter'|'tick'):boolean {
  const skill=step.data.skill(zone.skillId)
  // A zone of a skill without a unit is only a timer (Jupitel Thunder's delayed hit), not a unit on the ground.
  if(skill===undefined||skill.unit===null||skill.aegisName==='SA_LANDPROTECTOR'||!landProtected(step))return false
  if(on==='tick')return skill.type==='Magic'
  return !skill.flags.includes('IsSong')&&!skill.flags.includes('IsTrap')&&!skill.flags.includes('IgnoreLandProtector')
}

export function placeZone(step:FightStep,input:Omit<Zone,'id'>):Zone|null {
  const skill=step.data.skill(input.skillId)
  if(skill===undefined || skillDisabled(step.enc,input.skillId) || input.endsAtMs<=step.atMs || (input.tickMs!==null&&input.tickMs<=0)) return null
  const active=(step.enc.zones ?? []).filter(z=>z.endsAtMs>step.atMs)
  const land=skill.aegisName==='SA_LANDPROTECTOR'
  const underLand=active.some(z=>name(step,z)==='SA_LANDPROTECTOR')
  // Only Fire Pillar (skill.cpp:5830) and Pneuma (:3369) refuse to go down on Land Protector. A second Land Protector
  // deletes the first and itself (skill.cpp:11217-11220).
  if(!land && underLand && (skill.aegisName==='WZ_FIREPILLAR'||skill.aegisName==='AL_PNEUMA')) return null
  if(land && skill.unit!==null && underLand){
    for(const zone of active) if(name(step,zone)==='SA_LANDPROTECTOR') removeZone(step,zone.id,'removed')
    return null
  }
  const cap=skillLevel(skill.activeInstances,input.level) ?? 0
  if(cap>0 && active.filter(z=>z.ownerId===input.ownerId&&z.skillId===input.skillId).length>=cap) return null
  // skill.cpp:3369-3377: no Safety Wall or Pneuma goes down where either one already is (a second of the same kind
  // included).
  if(skill.aegisName==='AL_PNEUMA'||skill.aegisName==='MG_SAFETYWALL'){
    if([...step.enc.players,...step.enc.monsters].some(f=>covers(input,step.enc,f) && zonesCovering(step.enc,f).some(z=>{const other=name(step,z);return other==='AL_PNEUMA'||other==='MG_SAFETYWALL'}))) return null
  }
  if(land) for(const zone of [...(step.enc.zones ?? [])]){const other=step.data.skill(zone.skillId);if(other!==undefined&&landProtectorRemoves(other))removeZone(step,zone.id,'removed')}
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
  if(ctx!==null) runSkillHandler(step,ctx.caster,zone.skillId,()=>handlers.get(zone.skillId)?.end?.(ctx,reason))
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
  if(handler?.onEnter===undefined || zone.endsAtMs<=step.atMs || stoppedByLand(step,zone,'enter')) return
  const ctx=context(step,zone)
  if(ctx===null) return
  const members=[...step.enc.players,...step.enc.monsters].filter(f=>f.hp>0 && covers(zone,step.enc,f))
  updateZone(step.enc,zone.id,{enteredIds:members.map(f=>f.id)})
  for(const member of members) if(!zone.enteredIds?.includes(member.id)) runSkillHandler(step,ctx.caster,zone.skillId,()=>handler.onEnter!(ctx,member))
}

export function tickZonesAt(step:FightStep):void {
  for(const zone of [...(step.enc.zones ?? [])]) enterZone(step,zone)
  if(nextZoneAt(step.enc)>step.atMs) return
  for(const zone of [...(step.enc.zones ?? [])]){
    if(!step.enc.zones?.some(z=>z.id===zone.id)) continue
    // A unit's expiry is checked before it hits (skill.cpp:12217-12218, 12362-12369), so a timed pulse due on the
    // end does not land; a one-off burst (no interval) or a count-limited zone ends by itself and may land on it.
    const due=zone.nextTickAtMs
    if(due!==null && due<=step.atMs && (due<zone.endsAtMs || (due===zone.endsAtMs && (zone.tickMs===null || zone.hitsLeft!==null)))){
      updateZone(step.enc,zone.id,{nextTickAtMs:zone.tickMs===null?null:step.atMs+zone.tickMs})
      const ctx=context(step,zone)
      if(ctx!==null&&!stoppedByLand(step,zone,'tick')) runSkillHandler(step,ctx.caster,zone.skillId,()=>handlers.get(zone.skillId)?.tick?.(ctx))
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
    if(ctx!==null) hit=runSkillHandler(step,ctx.caster,zone.skillId,()=>handlers.get(zone.skillId)?.onHit?.(ctx,target,hit)) ?? hit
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
