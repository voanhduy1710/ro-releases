import {tuning} from '../../tuning.ts'
import {skillLevel} from '../level.ts'
import {registerSkill} from '../registry.ts'
import {ratioSkill,groundDamageSkill,statusSkill,firstUnitPassAt} from '../generic.ts'
import {enemiesOf,magicHit} from '../pipeline.ts'
import {registerZone,placeZone,removeZone,updateZone,knockBack,allowUnitHit,type ZoneContext} from '../zones.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {statusEntry} from '../../statuses/registry.ts'
import {distanceCells} from '../../fight/approach.ts'
import '../../statuses/jobs/wizard.ts'

function delayActor(ctx:ZoneContext):void {const next=ctx.enc.next[ctx.caster.id];if(next!==undefined)ctx.enc.next[ctx.caster.id]=Math.max(next,ctx.nowMs+ctx.caster.attackMotionMs)}

// ref: firepillar.cpp:20,28-33; battle.cpp:5999-6000; plan arms traps after 1000ms.
registerZone(80,{tick(ctx){
  const enemies=enemiesOf(ctx)
  if(enemies.length===0)return
  const used=ctx.caster.kind==='player'?{...ctx,skill:{...ctx.skill,hitCount:ctx.skill.hitCount.map(h=>-Math.abs(h))}}:ctx
  for(const target of enemies)if(magicHit(used,target,{ratioPercent:40+20*ctx.level,flatBonus:100+50*ctx.level})>0){
    const mob=target.mobId===null?undefined:ctx.data.mob(target.mobId),next=ctx.enc.next[target.id]
    if(next!==undefined&&!mob?.immunities.statusEffects&&target.attackRangeCells<=3&&distanceCells(ctx.enc,target,ctx.nowMs,ctx.data)>target.attackRangeCells)
      ctx.enc.next[target.id]=Math.max(next,ctx.nowMs)+(skillLevel(ctx.skill.duration2,ctx.level) ?? 0)
  }
  removeZone(ctx.step,ctx.zone.id,'used')
}})
registerSkill(80,{use(ctx){placeZone(ctx.step,{skillId:80,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'all',targetId:ctx.target?.id ?? null,row:null,
  endsAtMs:ctx.nowMs+(skillLevel(ctx.skill.duration1,ctx.level) ?? 0),tickMs:tuning.trapArmMs,nextTickAtMs:ctx.nowMs+tuning.trapArmMs,hitsLeft:1})}})
// ref: sightrasher.cpp:14-20,27-28. Requires Sight and ends it before the area attack. The Sight requirement is a
// player condition (skill_check_condition_castbegin takes a player, skill.cpp:8237); a monster casts it without one.
registerSkill(81,{usableOn:caster=>caster.kind!=='player'||hasStatus(caster,'Sight'),use(ctx){
  if(ctx.caster.kind==='player'&&!hasStatus(ctx.caster,'Sight'))return
  endStatuses(ctx.step,ctx.caster,['Sight'])
  for(const target of enemiesOf(ctx))if(magicHit(ctx,target,{ratioPercent:100+20*ctx.level})>0)knockBack(ctx.step,target,skillLevel(ctx.skill.knockback,ctx.level) ?? 0)
}})
// ref: meteorstorm.cpp:16-23,25-34. Abstract meteors cover all enemies, at the imported interval/count.
// Each meteor lands 700 ms after its effect starts, regardless of the interval (skill.cpp:12419-12437): at
// 700 + 1000·(i − 1) ms.
groundDamageSkill(83,{ratio:()=>100,inflict:{status:'Stun',ratePer10000:level=>3*level*100},firstPulseMs:700})
// ref: jupitelthunder.cpp:10-13; skill.cpp:3775-3780. Direct delayed hits are not terrain zones for LP.
registerZone(84,{tick(ctx){
  if(ctx.target!==null&&ctx.target.hp>0&&ctx.caster.hp>0){delayActor(ctx);if(magicHit(ctx,ctx.target,{ratioPercent:100})>0)knockBack(ctx.step,ctx.target,skillLevel(ctx.skill.knockback,ctx.level) ?? 0)}
  removeZone(ctx.step,ctx.zone.id,'used')
}})
registerSkill(84,{use(ctx){if(ctx.target!==null)placeZone(ctx.step,{skillId:84,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'one',targetId:ctx.target.id,row:null,endsAtMs:ctx.nowMs+150,tickMs:null,nextTickAtMs:ctx.nowMs+150,hitsLeft:null})}})
// ref: lordofvermilion.cpp:30-31,39-45. Negative DB hit count is a total displayed as ten hits.
groundDamageSkill(85,{ratio:level=>80+20*level,inflict:{status:'Blind',ratePer10000:level=>Math.min(4*level,40)*100}})
// ref: waterball.cpp:10-16; skill.cpp:3761-3802. No water terrain requirement is the plan default.
registerZone(86,{tick(ctx){
  if(ctx.target===null||ctx.target.hp<=0||ctx.caster.hp<=0){removeZone(ctx.step,ctx.zone.id,'removed');return}
  delayActor(ctx);magicHit(ctx,ctx.target,{ratioPercent:100+30*ctx.level})
  const left=(ctx.zone.hitsLeft ?? 1)-1
  if(left<=0)removeZone(ctx.step,ctx.zone.id,'used');else updateZone(ctx.enc,ctx.zone.id,{hitsLeft:left})
}})
registerSkill(86,{use(ctx){
  if(ctx.target===null)return
  const radius=ctx.skill.unit===null?0:skillLevel(ctx.skill.unit.layout,ctx.level) ?? 0,count=(radius*2+1)**2
  placeZone(ctx.step,{skillId:86,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'one',targetId:ctx.target.id,row:null,endsAtMs:ctx.nowMs+150*count,tickMs:150,nextTickAtMs:ctx.nowMs+150,hitsLeft:count})
}})
// ref: frostnova.cpp:28,36-38; status.cpp:2221-2223 rejects already frozen targets.
ratioSkill(88,{usableOn:(_caster,target)=>!hasStatus(target,'Freeze'),ratio:level=>Math.trunc((100+10*level)*2/3),inflict:{status:'Freeze',ratePer10000:(level,ctx)=>(ctx.caster.kind==='player'?33+5*level:35+3*level)*100}})
// ref: stormgust.cpp:25,38-46; skill.cpp:6860-6866. Counter belongs to target, not caster/zone.
registerZone(89,{tick(ctx){for(const target of enemiesOf(ctx)){
  if(!allowUnitHit(ctx,target))continue
  if(hasStatus(target,'Freeze')){target.stormGustHits=0;continue}
  target.stormGustHits=(target.stormGustHits ?? 0)+1
  if(magicHit(ctx,target,{ratioPercent:100+40*ctx.level})<=0){target.stormGustHits=0;continue}
  knockBack(ctx.step,target,skillLevel(ctx.skill.knockback,ctx.level) ?? 2)
  if(target.stormGustHits>=3&&applyStatus(ctx.step,target,'Freeze',{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration2,ctx.level) ?? 12000,ratePer10000:15000}))target.stormGustHits=0
  else if(target.stormGustHits>250)target.stormGustHits=0
}}})
registerSkill(89,{use(ctx){const interval=ctx.skill.unit?.intervalMs ?? 450,duration=skillLevel(ctx.skill.duration1,ctx.level) ?? 4600;placeZone(ctx.step,{skillId:89,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'all',targetId:null,row:null,endsAtMs:ctx.nowMs+duration,tickMs:interval,nextTickAtMs:firstUnitPassAt(ctx.nowMs,duration),hitsLeft:null})}})
// ref: earthspike.cpp:18-25 and heavensdrive.cpp:23-29; pre-renewal ratio remains 100%.
ratioSkill(90,{ratio:()=>100})
groundDamageSkill(91,{ratio:()=>100})
// ref: quagmire.cpp:9-14; status.cpp:11643-11645. End only the status owned by this ending zone.
registerZone(92,{onEnter(ctx,target){applyStatus(ctx.step,target,'Quagmire',{source:ctx.caster,level:ctx.level,durationMs:ctx.zone.endsAtMs-ctx.nowMs,ratePer10000:10000})},end(ctx){
  for(const target of enemiesOf(ctx)){const entry=statusEntry(target.statuses,'Quagmire');if(entry?.[1].sourceId===ctx.caster.id&&entry[1].endsAtMs<=ctx.zone.endsAtMs)endStatuses(ctx.step,target,[entry[0]])}
}})
registerSkill(92,{use(ctx){placeZone(ctx.step,{skillId:92,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'all',targetId:null,row:null,endsAtMs:ctx.nowMs+(skillLevel(ctx.skill.duration1,ctx.level) ?? 25000),tickMs:null,nextTickAtMs:null,hitsLeft:null})}})
// ref: sightblaster.cpp:13-17; status timer supplies its one-cell reactive pulse.
statusSkill(1006)
