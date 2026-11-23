import {registerStatus} from '../registry.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {enemiesOf,magicHit} from '../../skills/pipeline.ts'
import {distanceCells} from '../../fight/approach.ts'
import {knockBack} from '../../skills/zones.ts'

// ref: status.cpp:11643-11645,6850-6851,7058-7059. Monsters lose ten per level, players five.
registerStatus('Quagmire',{
  stats(status,stats){stats.agi=Math.max(0,stats.agi-5*status.level);stats.dex=Math.max(0,stats.dex-5*status.level)},
  fighter(status,self){const agi=Math.min(self.stats.agi,10*status.level),dex=Math.min(self.stats.dex,10*status.level);self.stats={...self.stats,agi:self.stats.agi-agi,dex:self.stats.dex-dex};self.flee-=agi;self.hit-=dex},
  started({step,self}){
    const mob=self.mobId===null?undefined:step.data.mob(self.mobId),next=step.enc.next[self.id]
    if(mob!==undefined&&next!==undefined&&self.attackRangeCells<=3){const cells=Math.max(0,distanceCells(step.enc,self,step.atMs,step.data)-self.attackRangeCells);step.enc.next[self.id]=next+Math.trunc(cells*mob.walkSpeed*50/100)}
  }
})
// ref: status.cpp:11285-11291,14204-14219,15278-15294; mage/sightblaster.cpp non-RENEWAL ratio is 100%.
registerStatus('SightBlaster',{tickMs:20,tick({step,self,name,status}){
  const skill=step.data.skill(1006)
  if(skill===undefined)return
  const ctx={step,enc:step.enc,data:step.data,rng:step.rng,caster:self,target:null,skill,level:status.level,nowMs:step.atMs,emit:(event:import('../../fight/events.ts').GameEvent)=>step.events?.push(event)}
  let hit=false
  for(const target of enemiesOf(ctx))if(distanceCells(step.enc,target,step.atMs,step.data)<=(skill.splashArea[0] ?? 1)){
    if(magicHit(ctx,target,{ratioPercent:100})>0){hit=true;knockBack(step,target,skill.knockback[0] ?? 3)}
  }
  if(hit)endStatuses(step,self,[name])
}})
