import {registerStatus,type StatusContext} from '../registry.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {physicalDamage} from '../../combat/physical.ts'
import {rollPerfectDodge} from '../../combat/hit.ts'
import {reportSkillDamage} from '../../skills/pipeline.ts'
import {fixedHit} from '../../fight/damage.ts'
import {removeZone} from '../../skills/zones.ts'
import {distanceCells} from '../../fight/approach.ts'

// ref: status.cpp:10930-10933; battle.cpp:7288-7304,3978-3981; martyrsreckoning.cpp:14-15.
registerStatus('Sacrifice',{
  start(){return [5]},
  replaceNormalAttack({step,self,name,status},target){
    const skill=step.data.skill(368)
    if(skill===undefined)return false
    const left=(status.vals?.[0] ?? 5)-1,cost=Math.trunc(self.maxHp*9/100)
    if(left<=0)endStatuses(step,self,[name])
    else self.statuses={...self.statuses,[name]:{...status,vals:[left]}}
    const hit=!rollPerfectDodge(target,step.rng)
    const damage=hit?physicalDamage(self,target,{critical:false,skill:{skillId:368,level:status.level,ratioPercent:90+10*status.level,hits:1,element:'Neutral',fixedDamage:cost}},step.rng,step.data):0
    reportSkillDamage({step,enc:step.enc,data:step.data,rng:step.rng,caster:self,target,skill,level:status.level,nowMs:step.atMs,emit:event=>step.events?.push(event)},target,hit,damage,'weapon')
    fixedHit(step,self,self,cost,368)
    return true
  }
})

function slowApproach({step,self}:StatusContext,percent:number):void {
  const mob=self.mobId===null?undefined:step.data.mob(self.mobId),next=step.enc.next[self.id]
  if(mob===undefined||next===undefined||self.attackRangeCells>3)return
  const cells=Math.max(0,distanceCells(step.enc,self,step.atMs,step.data)-self.attackRangeCells)
  step.enc.next[self.id]=next+Math.trunc(cells*mob.walkSpeed*percent/100)
}
// ref: status.cpp:11369-11375,14552-14561,8495-8496,8095; own upkeep vs hostile slow use distinct markers.
registerStatus('Gospel',{
  tickMs:status=>status.vals?.[0]===1?10000:0,
  aspdRate:status=>({add:status.vals?.[0]===1?0:250}),
  fighter(status,self){if(status.vals?.[0]!==1){self.attackMotionMs=Math.trunc(self.attackMotionMs*125/100);self.attackDelayMs=Math.trunc(self.attackDelayMs*125/100)}},
  started(ctx){if(ctx.status.vals?.[0]!==1)slowApproach(ctx,75)},
  tick({step,self,name,status}){
    if(step.atMs>=status.endsAtMs)return
    const hp=status.level>5?45:30,sp=status.level>5?35:20
    if(self.hp<=hp||self.sp<sp){endStatuses(step,self,[name]);return}
    self.hp-=hp;self.sp-=sp
  },
  end({step,self,status}){if(status.vals?.[0]===1)for(const zone of [...(step.enc.zones ?? [])])if(zone.ownerId===self.id&&zone.skillId===369)removeZone(step,zone.id,'removed')}
})

// ref: skill.cpp:7194-7257; status.cpp:3200-3209 and the named status_calc_* branches.
registerStatus('Scresist',{}) // resistance.ts adds level*100 after natural resistance caps.
registerStatus('Incmhprate',{poolPercent:(status,pool)=>pool==='hp'?status.level:0})
registerStatus('Incmsprate',{poolPercent:(status,pool)=>pool==='sp'?status.level:0})
registerStatus('Incallstatus',{
  stats(status,stats){for(const key of ['str','agi','vit','int','dex','luk'] as const)stats[key]+=status.level},
  fighter(status,self){self.stats={...self.stats};for(const key of ['str','agi','vit','int','dex','luk'] as const)self.stats[key]+=status.level}
})
registerStatus('Aspersio',{modify(_status,self){self.weapon={...self.weapon,element:'Holy'};if(self.leftWeapon!==null)self.leftWeapon={...self.leftWeapon,element:'Holy'}}})
registerStatus('Benedictio',{modify(_status,self){self.element='Holy';self.elementLevel=1}})
registerStatus('Incdefrate',{priority:-15,modify(status,self){self.def+=Math.trunc(self.def*status.level/100)}})
registerStatus('Incatkrate',{attackPercent:status=>status.level})
registerStatus('Inchit',{modify(status,self){self.hit+=status.level}})
registerStatus('Incflee',{modify(status,self){self.flee+=status.level}})
registerStatus('Incfleerate',{modify(status,self){self.flee+=Math.trunc(self.flee*status.level/100)}})
