import {registerStatus} from '../registry.ts'
import {isHidden,reveal} from '../../skills/hiding.ts'
import {distanceCells} from '../../fight/approach.ts'
import {magicHit} from '../../skills/pipeline.ts'
import type {GameEvent} from '../../fight/events.ts'

/** Acolyte first-job statuses (Ruwach, Decrease AGI, Signum Crucis). */

// ref: status.cpp:11286-11291 (val3 = splash, 20 ms checks), 14203-14219, 15260-15270: a hidden enemy in the area
// is revealed and takes AL_RUWACH level 1 as magic (ruwach.cpp:27: 100 + 45 = 145%). Like Sight, only the other
// side is looked at: the distances of this game are measured between the two sides.
registerStatus('Ruwach',{tickMs:20,tick({step,self}){
  const skill=step.data.skill(24)
  if(skill===undefined)return
  const enemies=step.enc.players.includes(self)?step.enc.monsters:step.enc.players
  const radius=skill.splashArea[0] ?? 2
  const ctx={step,enc:step.enc,data:step.data,rng:step.rng,caster:self,target:null,skill,level:1,nowMs:step.atMs,emit:(event:GameEvent)=>step.events?.push(event)}
  for(const target of enemies){
    if(target.hp<=0||!isHidden(target)||distanceCells(step.enc,target,step.atMs,step.data)>radius)continue
    reveal(step,target)
    magicHit(ctx,target,{ratioPercent:145})
  }
}})

// ref: status.cpp:10845-10854 (val2 = 2 + level), 6848-6849 (AGI), 2735-2751 (monster FLEE = level + AGI),
// 8080-8081 (walk speed +25%: a melee monster still walking in takes a quarter longer, as Quagmire does).
registerStatus('DecreaseAgi',{
  stats(status,stats){stats.agi=Math.max(0,stats.agi-(2+status.level))},
  fighter(status,self){const lost=Math.min(self.stats.agi,2+status.level);self.stats={...self.stats,agi:self.stats.agi-lost};self.flee-=lost},
  started({step,self}){
    const mob=self.mobId===null?undefined:step.data.mob(self.mobId),next=step.enc.next[self.id]
    if(mob!==undefined&&next!==undefined&&self.attackRangeCells<=3){const cells=Math.max(0,distanceCells(step.enc,self,step.atMs,step.data)-self.attackRangeCells);step.enc.next[self.id]=next+Math.trunc(cells*mob.walkSpeed*25/100)}
  }
})

// ref: status.cpp:10877-10880 (val2 = 10 + 4 x level), 7798-7799: hard DEF loses val2 percent.
registerStatus('SignumCrucis',{fighter(status,self){self.def-=Math.trunc(self.def*(10+4*status.level)/100)}})
