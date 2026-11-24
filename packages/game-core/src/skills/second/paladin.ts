import {skillLevel} from '../level.ts'
import {registerSkill,type SkillContext} from '../registry.ts'
import {miscDamage,firstUnitPassAt} from '../generic.ts'
import {weaponHit,healFighter} from '../pipeline.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {registerZone,placeZone,allowUnitHit} from '../zones.ts'
import type {Combatant} from '../../state/types.ts'
import type {Rng} from '../../rng.ts'
import '../../statuses/jobs/paladin.ts'
import {statusEntry} from '../../statuses/registry.ts'

// ref: battle.cpp:6428-6429; gloriadomini.cpp:29-34; status.cpp:1896-1933 (current SP, at least one).
registerSkill(367,{use(ctx){
  if(ctx.target===null)return
  if(miscDamage(ctx,ctx.target,500+300*ctx.level,{ignoreFlee:true})>0)ctx.target.sp=Math.max(0,ctx.target.sp-Math.max(1,Math.trunc(ctx.target.sp*(15+5*ctx.level)/100)))
}})
// ref: martyrsreckoning.cpp:18-24; status.cpp:10930-10933 overrides the zero DB duration to infinite.
registerSkill(368,{use(ctx){applyStatus(ctx.step,ctx.caster,'Sacrifice',{source:ctx.caster,level:ctx.level,durationMs:Number.MAX_SAFE_INTEGER-ctx.nowMs,ratePer10000:10000})}})
// ref: battle.cpp:4058-4077; shieldchain.cpp:38. Same shield base/order as Shield Boomerang, five DB hits.
// A player with a shield adds max(100, rnd_value(100, 7·weight/100 + (level + refine)²)) after the ratio
// (battle.cpp:4496-4507, no RENEWAL guard; added at 5468), and hits with +20 after the hit cap (battle.cpp:3314-3315).
registerSkill(480,{use(ctx){
  if(ctx.target===null)return
  const shield=ctx.step.world?.shield?.(ctx.caster.id)
  const player=ctx.caster.kind==='player'
  const base=ctx.caster.baseAtk+(!player?ctx.caster.atkMax:shield===null||shield===undefined?0:Math.trunc(shield.weight/10)+4*shield.refine)
  const level=ctx.level
  const constantAddition=ctx.caster.kind!=='player'||shield===null||shield===undefined?undefined:(rng:Rng)=>{
    const bonus=Math.trunc(7*shield.weight/100)+(level+shield.refine)**2
    return Math.max(100,rng.int(Math.min(100,bonus),Math.max(100,bonus)))
  }
  weaponHit(ctx,ctx.target,{ratioPercent:100+30*ctx.level,fixedDamage:base,defenseBeforeRatio:player,hitAfterCap:20,...(constantAddition===undefined?{}:{extra:{constantAddition}})})
}})

function status(ctx:SkillContext,target:Combatant,name:string,level:number,durationMs:number,vals?:number[]):void {
  applyStatus(ctx.step,target,name,{source:ctx.caster,level,durationMs,ratePer10000:10000,...(vals===undefined?{}:{vals})})
}
// ref: skill.cpp:7175-7293, exactly thirteen friendly and ten hostile outcomes.
function friendly(ctx:SkillContext,target:Combatant):void {
  const duration=skillLevel(ctx.skill.duration2,ctx.level) ?? 60000
  switch(ctx.rng.int(0,12)){
    case 0:healFighter(ctx,target,ctx.rng.int(1000,9999));break
    case 1:endStatuses(ctx.step,target,Object.keys(target.statuses).filter(name=>{const flags=ctx.data.status(name)?.flags;return !flags?.includes('NoClearbuff')&&(flags?.includes('Debuff')||flags?.includes('RemoveOnRefresh'))}));break
    case 2:status(ctx,target,'Scresist',100,duration);break
    case 3:status(ctx,target,'Incmhprate',100,duration);break
    case 4:status(ctx,target,'Incmsprate',100,duration);break
    case 5:status(ctx,target,'Incallstatus',20,duration);break
    case 6:status(ctx,target,'Blessing',10,ctx.data.skill(34)?.duration1[9] ?? 0);break
    case 7:status(ctx,target,'IncreaseAgi',10,ctx.data.skill(29)?.duration1[9] ?? 0);break
    case 8:status(ctx,target,'Aspersio',1,duration);break
    case 9:status(ctx,target,'Benedictio',1,duration);break
    case 10:status(ctx,target,'Incdefrate',25,10000);break
    case 11:status(ctx,target,'Incatkrate',100,duration);break
    case 12:status(ctx,target,'Inchit',50,duration);status(ctx,target,'Incflee',50,duration);break
  }
}
function hostile(ctx:SkillContext,target:Combatant):void {
  switch(ctx.rng.int(0,9)){
    case 0:{let damage=ctx.rng.int(3000,7999);damage-=Math.trunc(damage*target.def/100);damage-=target.def2;miscDamage(ctx,target,Math.max(0,damage),{ignoreFlee:true});break}
    case 1:miscDamage(ctx,target,ctx.rng.int(1500,5499),{ignoreFlee:true});break
    case 2:status(ctx,target,'Curse',1,1800000);break
    case 3:status(ctx,target,'Blind',1,1800000);break
    case 4:status(ctx,target,'Poison',1,1800000);break
    case 5:status(ctx,target,'Provoke',10,Number.MAX_SAFE_INTEGER-ctx.nowMs);break
    case 6:status(ctx,target,'Incdefrate',-100,20000);break
    case 7:status(ctx,target,'Incatkrate',-100,20000);break
    case 8:status(ctx,target,'Incfleerate',-100,20000);break
    case 9:status(ctx,target,'Gospel',1,20000,[0]);break
  }
}
registerZone(369,{tick(ctx){
  const allies=ctx.enc.players.includes(ctx.caster)?ctx.enc.players:ctx.enc.monsters
  for(const target of [...ctx.enc.players,...ctx.enc.monsters]){
    if(target.hp<=0||!allowUnitHit(ctx,target)||ctx.rng.int(0,99)>=50+5*ctx.level||target===ctx.caster)continue
    if(allies.includes(target))friendly(ctx,target);else hostile(ctx,target)
  }
},end(ctx){if(hasStatus(ctx.caster,'Gospel'))endStatuses(ctx.step,ctx.caster,['Gospel'])}})
// ref: battlechant.cpp:17-30; status.cpp:11369-11375 clears the caster's ordinary buffs/debuffs.
registerSkill(369,{use(ctx){
  if(statusEntry(ctx.caster.statuses,'Gospel')?.[1].vals?.[0]===1){endStatuses(ctx.step,ctx.caster,['Gospel']);return}
  const duration=skillLevel(ctx.skill.duration1,ctx.level) ?? 60000
  const zone=placeZone(ctx.step,{skillId:369,level:ctx.level,ownerId:ctx.caster.id,side:'both',covers:'all',targetId:null,row:null,
    endsAtMs:ctx.nowMs+duration,tickMs:ctx.skill.unit?.intervalMs ?? 10000,nextTickAtMs:firstUnitPassAt(ctx.nowMs,duration),hitsLeft:null})
  if(zone===null)return
  endStatuses(ctx.step,ctx.caster,Object.keys(ctx.caster.statuses).filter(name=>!ctx.data.status(name)?.flags.includes('NoClearbuff')))
  status(ctx,ctx.caster,'Gospel',ctx.level,skillLevel(ctx.skill.duration1,ctx.level) ?? 60000,[1])
}})
