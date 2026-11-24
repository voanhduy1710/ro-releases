import {registerSkill} from '../registry.ts'
import {statusSkill} from '../generic.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {statusEntry} from '../../statuses/registry.ts'
import {endStatuses,startStatus,refit} from '../../fight/status-changes.ts'
import {placeZone,registerZone,removeZone} from '../zones.ts'
import {castTriggeredSkill} from '../autocast.ts'
import {skillLevel} from '../level.ts'
import {monsterCastBroken} from '../monster-ai.ts'
import '../../statuses/jobs/professor.ts'

// ref: mage/indulge.cpp:16-29. HP is paid by the effect, separately from the database SP cost.
registerSkill(373,{usableOn:(caster,target)=>caster.id===target.id&&caster.hp>Math.trunc(caster.maxHp/10),use(ctx){
  const hp=Math.trunc(ctx.caster.maxHp/10);if(ctx.caster.hp<=hp)return
  ctx.caster.hp-=hp;ctx.caster.sp=Math.min(ctx.caster.maxSp,ctx.caster.sp+hp*ctx.level)
}})
// ref: mage/soulexhale.cpp:24-63. Pre-renewal swaps raw amounts, not percentages or halved pools.
registerSkill(374,{usableOn:(caster,target)=>caster.id!==target.id&&(target.kind!=='monster'||target.soulChanged!==true),use(ctx){
  const target=ctx.target;if(target===null||target===ctx.caster)return
  if(target.kind==='monster'){if(target.soulChanged)return;target.soulChanged=true;ctx.caster.sp=Math.min(ctx.caster.maxSp,ctx.caster.sp+Math.trunc(ctx.caster.maxSp*3/100));return}
  const sp=ctx.caster.sp;ctx.caster.sp=Math.min(ctx.caster.maxSp,target.sp)
  if(!hasStatus(target,'Norecover_state'))target.sp=Math.min(target.maxSp,sp)
}})
// ref: mage/mindbreaker.cpp:24-62. Reapplying fails silently; success cancels the target's cast. battle_check_undead with
// undead_detect_type 0 (conf/battle/battle.conf:72) checks the Undead element only, not the race.
registerSkill(402,{usableOn:(_caster,target,_enc,_level,_selected,data)=>target.element!=='Undead'&&!hasStatus(target,'Mindbreaker')&&!(target.mobId!==null&&data?.mob(target.mobId)?.immunities.statusEffects),use(ctx){
  const target=ctx.target;if(target===null||target.element==='Undead'||hasStatus(target,'Mindbreaker')||target.mobId!==null&&ctx.data.mob(target.mobId)?.immunities.statusEffects)return
  if(applyStatus(ctx.step,target,'Mindbreaker',{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration1,ctx.level) ?? 30000,ratePer10000:(55+5*ctx.level)*100})&&target.casting!==undefined){const cast=target.casting;delete target.casting;if((target.skills?.[278] ?? 0)>0)refit(ctx.step,target);ctx.enc.next[target.id]=ctx.nowMs;ctx.emit({kind:'castCancel',atMs:ctx.nowMs,partyId:ctx.step.partyId,sourceId:target.id,skillId:cast.skillId})
    // unit_skillcastcancel (mindbreaker.cpp:46): a monster waits its attack delay and its line delay starts.
    if(target.kind==='monster')monsterCastBroken(ctx.step,target,cast)}
}})
registerSkill(403,{use(ctx){applyStatus(ctx.step,ctx.caster,'Memorize',{source:ctx.caster,level:ctx.level,durationMs:Number.MAX_SAFE_INTEGER-ctx.nowMs,ratePer10000:10000})}})
// ref: skill.cpp:6587-6594,6314-6318,7775-7788; mage/blindingmist.cpp:12-22.
registerZone(404,{
  onEnter(ctx,target){
    applyStatus(ctx.step,target,'Fogwall',{source:ctx.caster,level:ctx.level,durationMs:ctx.zone.endsAtMs-ctx.nowMs,ratePer10000:10000,vals:[Number(ctx.zone.id.slice(1))]})
    if(ctx.enc.players.includes(target)!==ctx.enc.players.includes(ctx.caster)&&!hasStatus(target,'Deluge')&&applyStatus(ctx.step,target,'Blind',{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration2,ctx.level) ?? 10000,ratePer10000:10000})){
      const entry=statusEntry(target.statuses,'Blind')!;target.statuses={...target.statuses,[entry[0]]:{...entry[1],endsAtMs:ctx.zone.endsAtMs+30000}}
    }
  },
  end(ctx){for(const target of [...ctx.enc.players,...ctx.enc.monsters]){const entry=statusEntry(target.statuses,'Fogwall');if(entry?.[1].vals?.[0]!==Number(ctx.zone.id.slice(1)))continue
    endStatuses(ctx.step,target,[entry[0]])
    const blind=statusEntry(target.statuses,'Blind');if(blind!==undefined){if(target.kind==='player')endStatuses(ctx.step,target,[blind[0]]);else startStatus(ctx.step,target,blind[0],{...blind[1],endsAtMs:ctx.nowMs+30000})}
  }}
})
registerSkill(404,{use(ctx){const duration=(skillLevel(ctx.skill.duration1,ctx.level) ?? 20000)*((ctx.enc.zones ?? []).some(zone=>zone.skillId===286&&zone.endsAtMs>ctx.nowMs)?2:1);placeZone(ctx.step,{skillId:404,level:ctx.level,ownerId:ctx.caster.id,side:'both',covers:'all',targetId:null,row:null,endsAtMs:ctx.nowMs+duration,tickMs:null,nextTickAtMs:null,hitsLeft:null})}})
// ref: skill.cpp:6405-6452 (PvM 8/16/8 seconds, three independent units),11996-12014.
registerZone(405,{end(ctx){
  const target=ctx.target;if(target===null)return
  const entry=statusEntry(target.statuses,'Spiderweb');if(entry===undefined)return
  const vals=[...(entry[1].vals ?? [])],at=vals.slice(0,3).indexOf(Number(ctx.zone.id.slice(1)))
  if(at<0)return;vals[at]=0
  if(vals.slice(0,3).every(id=>id===0))endStatuses(ctx.step,target,[entry[0]])
  else target.statuses={...target.statuses,[entry[0]]:{...entry[1],vals}}
}})
registerSkill(405,{use(ctx){
  const target=ctx.target;if(target===null)return
  const old=statusEntry(target.statuses,'Spiderweb')?.[1],ids=[...(old?.vals?.slice(0,3) ?? [0,0,0])]
  if(ids.every(id=>id>0))return
  const duration=(skillLevel(ctx.skill.duration2,ctx.level) ?? 8000)*(old!==undefined&&old.level<2?old.level+1:1)
  const zone=placeZone(ctx.step,{skillId:405,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'one',targetId:target.id,row:null,endsAtMs:ctx.nowMs+duration,tickMs:null,nextTickAtMs:null,hitsLeft:null})
  if(zone===null)return
  ids[ids.indexOf(0)]=Number(zone.id.slice(1))
  if(!applyStatus(ctx.step,target,'Spiderweb',{source:ctx.caster,level:(old?.level ?? 0)+1,durationMs:Math.max(old?.endsAtMs ?? 0,zone.endsAtMs)-ctx.nowMs,ratePer10000:10000,noRateDef:true,vals:[...ids,old?.endsAtMs ?? ctx.nowMs,old?.vals?.[4] ?? 0]}))removeZone(ctx.step,zone.id,'removed')
}})
statusSkill(482)
registerZone(482,{tick(ctx){const id=ctx.zone.vals?.[0],level=ctx.zone.vals?.[1];if(ctx.target!==null&&id!==undefined&&level!==undefined)castTriggeredSkill(ctx.step,ctx.caster,ctx.target,id,level,true);removeZone(ctx.step,ctx.zone.id,'used')}})
