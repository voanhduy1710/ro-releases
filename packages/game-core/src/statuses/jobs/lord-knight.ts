import {registerStatus,statusEntry} from '../registry.ts'
import {applyStatus} from '../engine.ts'
import {startStatus,endStatuses} from '../../fight/status-changes.ts'
import {distanceCells} from '../../fight/approach.ts'
import type {StatusContext} from '../registry.ts'
import {skillLevel} from '../../skills/level.ts'

/** No-map movement seam: movement impairments delay only a melee monster still approaching. */
function delayApproach(ctx:StatusContext,percent:number,flatMs=0):void {
  const {step,self}=ctx,mob=self.mobId===null?undefined:step.data.mob(self.mobId)
  if(mob===undefined || self.attackRangeCells>3) return
  const remaining=Math.max(0,distanceCells(step.enc,self,step.atMs,step.data)-self.attackRangeCells)
  if(remaining<=0) return
  const next=step.enc.next[self.id]
  if(next!==undefined)step.enc.next[self.id]=next+flatMs+Math.trunc(remaining*mob.walkSpeed*percent/100)
}

// ref: battle.cpp:4917-4927; the physical damage pipeline applies the flat bonus after DEF/mastery.
registerStatus('AuraBlade',{})
// ref: status.cpp:11343-11345; battle.cpp:1590-1594. WS_CARTTERMINATION bypasses Parrying.
registerStatus('Parrying',{
  start({status}){return [20+3*status.level]},
  onDamageTaken({step,status},hit){return hit.kind==='weapon'&&hit.skillId!==485&&step.rng.int(0,99)<(status.vals?.[0] ?? 20+3*status.level)?{...hit,amount:0,blocked:true}:hit}
})
// ref: status.cpp:11609-11618,7555-7556,7800-7801,7884-7885; battle.cpp:4368-4369.
registerStatus('Concentration',{
  priority:-10,
  modify(status,self){self.hit+=10*status.level;self.def-=Math.trunc(self.def*5*status.level/100);self.def2-=Math.trunc(self.def2*5*status.level/100)},
  attackPercent:status=>5*status.level,
  started({step,self,status}){applyStatus(step,self,'Endure',{source:self,level:1,durationMs:status.endsAtMs-step.atMs,ratePer10000:10000})},
  end({step,self}){if(statusEntry(self.statuses,'Endure')?.[1].vals?.[0]!==1)endStatuses(step,self,['Endure'])}
})
// ref: status.cpp:11332-11340,14360-14365,5430-5435; rest translation is in tuning.ts.
registerStatus('TensionRelax',{})
// ref: status.cpp:11356-11367,13248-13255,14508-14514,13718-13728,3206-3207,7679-7680.
registerStatus('Berserk',{
  priority:-20,
  poolPercent:(_status,pool)=>pool==='hp'?200:0,
  aspdRate:()=>({add:-300}),
  weaponRatioBonus:()=>100,
  modify(_status,self){self.def=0;self.def2=0;self.mdef=0;self.mdef2=0;self.flee-=Math.trunc(self.flee/2)},
  fighter(_status,self){self.maxHp*=3;self.attackMotionMs=Math.max(1,Math.trunc(self.attackMotionMs*7/10));self.attackDelayMs=Math.max(1,Math.trunc(self.attackDelayMs*7/10))},
  tickMs:10000,
  started({step,self,name,status}){
    self.hp=self.maxHp;self.sp=0
    self.statuses={...self.statuses,[name]:{...status,vals:[Math.trunc(self.maxHp*5/100)]}}
    applyStatus(step,self,'Endure',{source:self,level:10,durationMs:status.endsAtMs-step.atMs,ratePer10000:10000,vals:[1]})
  },
  tick({step,self,name,status}){
    if(step.atMs>=status.endsAtMs) return
    const amount=status.vals?.[0] ?? Math.trunc(self.maxHp*5/100)
    if(self.hp<=amount){endStatuses(step,self,[name]);return}
    self.hp-=amount
    step.events?.push({kind:'statusTick',atMs:step.atMs,partyId:step.partyId,id:self.id,status:name,damage:amount,hp:self.hp})
    if(self.hp<=100)endStatuses(step,self,[name])
  },
  end({step,self,status},reason){
    if(reason==='death'||self.hp<=0) return
    if(reason!=='dispelled')self.hp=Math.min(self.hp,100)
    if(statusEntry(self.statuses,'Endure')?.[1].vals?.[0]===1)endStatuses(step,self,['Endure'])
    startStatus(step,self,'Regeneration',{level:10,endsAtMs:step.atMs+(skillLevel(step.data.skill(359)?.duration1,status.level) ?? 300000),vals:[0,0,3]})
  }
})
registerStatus('Regeneration',{})
// ref: status.cpp:10795-10799,11351-11354,7893-7895,8501-8505; battle.cpp:4372-4373.
registerStatus('JointBeat',{
  aspdRate(status){const bits=status.vals?.[0] ?? 0;return {add:(bits&2?250:0)+(bits&4?100:0)}},
  modify(status,self){const bits=status.vals?.[0] ?? 0;self.def2-=Math.trunc(self.def2*(bits&8?50:0)/100)+Math.trunc(self.def2*(bits&16?25:0)/100)},
  fighter(status,self){const bits=status.vals?.[0] ?? 0,rate=1000+(bits&2?250:0)+(bits&4?100:0);self.attackMotionMs=Math.trunc(self.attackMotionMs*rate/1000);self.attackDelayMs=Math.trunc(self.attackDelayMs*rate/1000)},
  attackPercent:status=>((status.vals?.[0] ?? 0)&16)?-25:0,
  started(ctx){
    const {step,self,status}=ctx,bits=status.vals?.[1] ?? status.vals?.[0] ?? 0
    delayApproach(ctx,(bits&1?50:0)+(bits&4?30:0))
    if((status.vals?.[0] ?? 0)&32)applyStatus(step,self,'Bleeding',{source:step.enc.players.concat(step.enc.monsters).find(f=>f.id===status.sourceId) ?? self,level:status.level,durationMs:status.endsAtMs-step.atMs,ratePer10000:10000})
  }
})
// ref: spiralpierce.cpp:35-40; Ankle is movement immobilization, not a no-attack status.
registerStatus('Ankle',{started(ctx){delayApproach(ctx,0,Math.max(0,ctx.status.endsAtMs-ctx.step.atMs))}})
