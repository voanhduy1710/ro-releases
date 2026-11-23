import type {Combatant} from '../../state/types.ts'
import type {FightStep} from '../../fight/world.ts'
import {registerStatus} from '../registry.ts'
import {endStatuses,startStatus} from '../../fight/status-changes.ts'

const SHORT_MAX=32767
const isMonster=(self:Combatant)=>self.kind!=='player'

/**
 * Strips. On a player the piece comes off (equipment/worn.ts); on anything else val2 is a percentage taken off
 * (status.cpp:10968-10983): weapon attack 25% (battle.cpp:4366-4367), hard DEF 15% (status.cpp:7806-7807),
 * VIT 40% (status.cpp:6933-6934) and INT 40% (status.cpp:7015-7017). A changed VIT or INT moves soft DEF, soft
 * MDEF and MATK the way status_calc_bl_ works them out again (status.cpp:5882-5900, 6041-6080, 6239-6243).
 */
function stripVal(percent:number){return ({self}:{self:Combatant})=>[0,isMonster(self)?percent:0]}
registerStatus('Stripweapon',{
  start:stripVal(25),
  attackPercent(status){return -(status.vals?.[1] ?? 0)}
})
registerStatus('Stripshield',{
  start:stripVal(15),
  fighter(status,self){self.def-=Math.trunc(self.def*(status.vals?.[1] ?? 0)/100)}
})
registerStatus('Striparmor',{
  start:stripVal(40),
  fighter(status,self){
    const vit=self.stats.vit,lost=Math.trunc(vit*(status.vals?.[1] ?? 0)/100)
    if(lost===0) return
    self.stats={...self.stats,vit:vit-lost}
    self.def2=Math.max(0,Math.min(SHORT_MAX,self.def2-lost))
    // A monster's magic defence holds VIT / 2 (combat/monster.ts), worked out again from the lowered VIT.
    self.mdef2=Math.max(0,Math.min(SHORT_MAX,self.mdef2-(Math.trunc(vit/2)-Math.trunc((vit-lost)/2))))
  }
})
registerStatus('Striphelm',{
  start:stripVal(40),
  fighter(status,self){
    const int=self.stats.int,lost=Math.trunc(int*(status.vals?.[1] ?? 0)/100)
    if(lost===0) return
    const now=int-lost
    self.stats={...self.stats,int:now}
    self.mdef2=Math.max(0,Math.min(SHORT_MAX,self.mdef2-lost))
    // Pre-renewal status_base_matk_min / _max (status.cpp:2735-2751), as combat/monster.ts.
    self.matkMin=now+Math.trunc(now/7)*Math.trunc(now/7)
    self.matkMax=now+Math.trunc(now/5)*Math.trunc(now/5)
  }
})

function fighterById(step:FightStep,id:string|null|undefined):Combatant|undefined {
  return id==null?undefined:[...step.enc.players,...step.enc.monsters].find(f=>f.id===id)
}

/**
 * Close Confine (status.cpp:11487-11507, 13675-13690, 15296-15301). The held target carries Closeconfine2 with
 * the holder's id; the holder carries Closeconfine: vals [targets held, flee bonus 10], lasting the hold plus
 * one second and refreshed by each new hold. A hold that ends frees one target of the holder; the holder's own
 * status ending frees every target it holds.
 */
registerStatus('Closeconfine',{
  modify(status,self){self.flee+=status.vals?.[1] ?? 10},
  end(ctx){
    for(const target of [...ctx.step.enc.players,...ctx.step.enc.monsters]){
      const held=Object.entries(target.statuses).find(([name,status])=>name.toLowerCase()==='closeconfine2'&&status.sourceId===ctx.self.id)
      if(held!==undefined) endStatuses(ctx.step,target,[held[0]])
    }
  }
})
registerStatus('Closeconfine2',{
  started(ctx){
    const holder=fighterById(ctx.step,ctx.status.sourceId)
    if(holder===undefined||holder.hp<=0) return
    const hold=Object.entries(holder.statuses).find(([name])=>name.toLowerCase()==='closeconfine')
    const endsAtMs=Math.min(Number.MAX_SAFE_INTEGER,ctx.status.endsAtMs+1000)
    if(hold===undefined){
      startStatus(ctx.step,holder,'Closeconfine',{level:ctx.status.level,endsAtMs,sourceId:holder.id,vals:[1,10],nextTickAtMs:null})
      return
    }
    const [name,status]=hold
    holder.statuses={...holder.statuses,[name]:{...status,endsAtMs,vals:[(status.vals?.[0] ?? 1)+1,status.vals?.[1] ?? 10]}}
  },
  end(ctx){
    const holder=fighterById(ctx.step,ctx.status.sourceId)
    const hold=holder===undefined?undefined:Object.entries(holder.statuses).find(([name])=>name.toLowerCase()==='closeconfine')
    if(holder===undefined||hold===undefined) return
    const [name,status]=hold,left=(status.vals?.[0] ?? 1)-1
    if(left<=0) endStatuses(ctx.step,holder,[name])
    else holder.statuses={...holder.statuses,[name]:{...status,vals:[left,status.vals?.[1] ?? 10]}}
  }
})
