import {statusImmune} from '../../statuses/resistance.ts'
import type {Combatant} from '../../state/types.ts'
import {registerSkill,type SkillContext} from '../registry.ts'
import {registerPassive} from '../passives.ts'
import {statusSkill} from '../generic.ts'
import {healFighter,itemRequirements} from '../pipeline.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {endStatuses,refit} from '../../fight/status-changes.ts'
import {fixedHit} from '../../fight/damage.ts'
import {statusEntry} from '../../statuses/registry.ts'
import {registerZone,placeZone,removeZone} from '../zones.ts'
import {skillLevel} from '../level.ts'
import {monsterCastBroken} from '../monster-ai.ts'
import '../../statuses/jobs/sage.ts'

// ref: battle.cpp:2390-2391 and status.cpp:4625-4626,4279-4282,4682-4691.
registerPassive(274,{mastery:(level,_self,_target,type)=>type==='Book'?3*level:0})
registerPassive(278,{}) // Concurrent casts/attacks and pre-clamp ASPD are in the scheduling/derive seams.
registerPassive(284,{bonuses:level=>[{kind:'stat',stat:'int',value:Math.trunc((level+1)/2)},{kind:'physicalDamageVsRace',race:'Dragon',percent:4*level},{kind:'magicDamageVsRace',race:'Dragon',percent:2*level},{kind:'damageReductionFromRace',race:'Dragon',percent:4*level}]})
statusSkill(276)

// ref: mage/spellbreaker.cpp:25-75. Spell Breaker counters Magic Rod even if the target isn't casting.
registerSkill(277,{usableOn:(_caster,target)=>target.casting!==undefined||hasStatus(target,'MagicRod'),use(ctx){
  const target=ctx.target;if(target===null)return
  if(target.kind==='player'&&hasStatus(target,'MagicRod')){
    const taken=Math.min(ctx.caster.sp,Math.max(1,Math.trunc(ctx.caster.maxSp*20/100)));ctx.caster.sp-=taken;target.sp=Math.min(target.maxSp,target.sp+taken);return
  }
  const cast=target.casting;if(cast===undefined)return
  if(target.mobId!==null&&ctx.data.mob(target.mobId)?.immunities.statusEffects&&ctx.rng.int(0,99)>=10)return
  const skill=ctx.data.skill(cast.skillId),sp=skillLevel(skill?.requires.spCost,cast.level) ?? 0
  delete target.casting;if((target.skills?.[278] ?? 0)>0)refit(ctx.step,target)
  ctx.enc.next[target.id]=ctx.nowMs
  ctx.emit({kind:'castCancel',atMs:ctx.nowMs,partyId:ctx.step.partyId,sourceId:target.id,skillId:cast.skillId})
  // unit_skillcastcancel (spellbreaker.cpp:46): a monster waits its attack delay and its line delay starts.
  if(target.kind==='monster')monsterCastBroken(ctx.step,target,cast)
  target.sp=Math.max(0,target.sp-sp);ctx.caster.sp=Math.min(ctx.caster.maxSp,ctx.caster.sp+Math.trunc(sp*25*(ctx.level-1)/100))
  const hp=target.kind!=='player'&&ctx.level>=5?Math.trunc(target.maxHp/50):0
  if(hp>0&&hp<target.hp){fixedHit(ctx.step,ctx.caster,target,hp,277);healFighter(ctx,ctx.caster,Math.trunc(hp/2))}
}})

/** Reference menu order; absent selection uses the first learned, unlocked spell. No numeric defaults are invented. */
export function autoSpellChoice(caster:Combatant,level:number,selected?:number):{id:number;level:number}|null {
  const options:[[number,number,number],...[number,number,number][]]=[[11,1,3],[14,2,Math.min(3,level-1)],[19,2,Math.min(3,level-1)],[20,2,Math.min(3,level-1)],[13,5,Math.min(3,level-4)],[17,8,Math.min(2,level-7)],[15,10,1]]
  const choice=options.find(([id,unlocked])=>(selected===undefined||selected===id)&&level>=unlocked&&(caster.skills?.[id] ?? 0)>0)
  return choice===undefined?null:{id:choice[0],level:Math.min(choice[2],caster.skills![choice[0]]!)}
}
registerSkill(279,{usableOn:(caster,_target,_enc,level=1,selected)=>caster.kind!=='player'||autoSpellChoice(caster,level,selected)!==null,use(ctx){
  // mage/hindsight.cpp:25-56: NPCs choose automatically and can exceed player spell caps.
  const choice=ctx.caster.kind==='player'?autoSpellChoice(ctx.caster,ctx.level,ctx.selectedSkillId):ctx.level>=10?{id:15,level:ctx.level-9}:ctx.level>=8?{id:17,level:ctx.level-7}:ctx.level>=5?{id:13,level:ctx.level-4}:ctx.level>=2?{id:[14,19,20][ctx.rng.int(0,2)]!,level:ctx.level-1}:{id:11,level:3}
  if(choice===null)return
  applyStatus(ctx.step,ctx.caster,'Autospell',{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration1,ctx.level) ?? 0,ratePer10000:10000,vals:[choice.id,choice.level,5+2*ctx.level]})
}})
// ref: mage/endow{blaze,tsunami,tornado,quake}.cpp:22-42. Failure unequips, never destroys, a player's weapon.
for(const id of [280,281,282,283])registerSkill(id,{usableOn:(_caster,target)=>target.kind!=='player'||target.weapon.type!=='Fist',use(ctx){
  const target=ctx.target;if(target===null||target.kind==='player'&&target.weapon.type==='Fist'||ctx.skill.status===null)return
  if(!applyStatus(ctx.step,target,ctx.skill.status,{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration1,ctx.level) ?? 0,ratePer10000:(60+10*ctx.level)*100,noRateDef:true,noTickDef:true})&&target.kind==='player'){
    ctx.step.world?.unequipRightHand?.(target.id);refit(ctx.step,target)
  }
}})

function endField(ctx:SkillContext,zoneId:string,name:string):void {
  for(const target of [...ctx.enc.players,...ctx.enc.monsters]){const entry=statusEntry(target.statuses,name);if(entry?.[1].vals?.[2]===Number(zoneId.slice(1)))endStatuses(ctx.step,target,[entry[0]])}
}
for(const id of [285,286,287]){
  registerZone(id,{onEnter(ctx,target){if(ctx.skill.status!==null)applyStatus(ctx.step,target,ctx.skill.status,{source:ctx.caster,level:ctx.level,durationMs:ctx.zone.endsAtMs-ctx.nowMs,ratePer10000:10000,vals:[0,0,Number(ctx.zone.id.slice(1))]})},end(ctx){if(ctx.skill.status!==null)endField(ctx,ctx.zone.id,ctx.skill.status)}})
  registerSkill(id,{use(ctx){
    const side=ctx.enc.players.includes(ctx.caster)?'party':'monsters'
    const old=(ctx.enc.zones ?? []).filter(zone=>[285,286,287].includes(zone.skillId)&&zone.side===side)
    if(old.some(zone=>zone.ownerId===ctx.caster.id&&zone.endsAtMs>ctx.nowMs))for(const item of itemRequirements(ctx.skill,ctx.level,ctx.caster))ctx.refundItem?.(item.itemId,item.amount)
    for(const zone of old)removeZone(ctx.step,zone.id,'removed')
    placeZone(ctx.step,{skillId:id,level:ctx.level,ownerId:ctx.caster.id,side,covers:'all',targetId:null,row:null,endsAtMs:ctx.nowMs+(skillLevel(ctx.skill.duration1,ctx.level) ?? 0),tickMs:null,nextTickAtMs:null,hitsLeft:null})
  }})
}
registerSkill(288,{use(ctx){placeZone(ctx.step,{skillId:288,level:ctx.level,ownerId:ctx.caster.id,side:'both',covers:'all',targetId:null,row:null,endsAtMs:ctx.nowMs+(skillLevel(ctx.skill.duration1,ctx.level) ?? 0),tickMs:null,nextTickAtMs:null,hitsLeft:null})}})
// ref: mage/dispell.cpp:14-77. The eight songs are never dispelled (`dispel_song: no`, conf/battle/skill.conf:422;
// dispell.cpp:56-61), nor is monster Assumptio. Boss monsters are
// not spared: the only immunity is status_isimmune (Hermode, Golden Thief Bug), checked after the success roll.
registerSkill(289,{use(ctx){
  const target=ctx.target;if(target===null||ctx.rng.int(0,99)>=50+10*ctx.level||statusImmune(target))return
  const songs=new Set(['whistle','assncros','poembragi','appleidun','humming','dontforgetme','fortune','service4u'])
  endStatuses(ctx.step,target,Object.keys(target.statuses).filter(name=>!ctx.data.status(name)?.flags.includes('NoDispell')&&!(name.toLowerCase()==='assumptio'&&target.kind==='monster')&&!songs.has(name.toLowerCase())),'dispelled')
}})
// ref: mage/elementalchange{water,earth,fire,wind}.cpp; status.cpp SC_ELEMENTALCHANGE rolls level 1..4.
for(const [id,element] of [[1008,1],[1017,2],[1018,3],[1019,4]] as const)registerSkill(id,{usableOn:(caster,target,_enc,_level,_selected,data)=>caster.kind!=='player'||target.kind==='monster'&&!(data!==undefined&&target.mobId!==null?data.mob(target.mobId)?.immunities.statusEffects:target.monsterClass==='Boss'),use(ctx){
  const target=ctx.target;if(target===null||ctx.caster.kind==='player'&&(target.kind!=='monster'||target.mobId!==null&&ctx.data.mob(target.mobId)?.immunities.statusEffects))return
  applyStatus(ctx.step,target,'Elementalchange',{source:ctx.caster,level:ctx.level===1?ctx.rng.int(1,4):Math.min(4,ctx.level),durationMs:skillLevel(ctx.skill.duration1,ctx.level) ?? 0,ratePer10000:10000,vals:[element]})
}})
