import {registerStatus} from '../registry.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {physicalDamageByHand} from '../../combat/physical.ts'
import {reportSkillDamage} from '../../skills/pipeline.ts'

// ref: status.cpp:11050-11054,8417-8419; quicken is additive with gear before ASPD limits.
registerStatus('TwoHandQuicken',{
  start({status}){return [300+Math.max(0,status.level-10)*20]},
  aspdRate(status){return {quicken:status.vals?.[0] ?? 300}},
  fighter(status,self){
    const rate=1000-(status.vals?.[0] ?? 300)
    self.attackMotionMs=Math.max(1,Math.trunc(self.attackMotionMs*rate/1000))
    self.attackDelayMs=Math.max(1,Math.trunc(self.attackDelayMs*rate/1000))
  }
})

// ref: battle.cpp:7215-7227,3073-3078; counterattack.cpp:11-13; auto_counter_type=15 (skill.conf:116).
registerStatus('AutoCounter',{
  onNormalAttack({step,self,name,status},source){
    if(source.attackRangeCells>self.attackRangeCells+1) return false
    endStatuses(step,self,[name])
    const skill=step.data.skill(61)
    if(skill===undefined) return false
    const damage=physicalDamageByHand(self,source,{critical:true,skill:{skillId:61,level:status.level,ratioPercent:100,hits:1,element:self.weapon.element,normal:true}},step.rng,step.data)
    reportSkillDamage({step,enc:step.enc,data:step.data,rng:step.rng,caster:self,target:source,skill,level:status.level,nowMs:step.atMs,emit:event=>step.events?.push(event)},source,true,damage.right,'weapon',damage.websConsumed)
    return true
  }
})
