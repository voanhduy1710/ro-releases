import type {FightStep} from '../fight/world.ts'
import type {Combatant} from '../state/types.ts'
import {skillHandler} from './registry.ts'
import {runSkillHandler,skillDisabled} from './failure.ts'

/** Effect only: triggered skills have no cast timer; their caller pays the reference trigger cost/delay. */
export function castTriggeredSkill(step:FightStep,caster:Combatant,target:Combatant,skillId:number,level:number,repeated=false):void {
  const skill=step.data.skill(skillId),handler=skillHandler(skillId)
  if(skill===undefined||handler===undefined||caster.hp<=0||target.hp<=0||skillDisabled(step.enc,skillId))return
  step.events?.push({kind:'skillUsed',atMs:step.atMs,partyId:step.partyId,sourceId:caster.id,targetId:target.id,skillId,level,hp:caster.hp,sp:caster.sp})
  runSkillHandler(step,caster,skillId,()=>handler.use({step,enc:step.enc,data:step.data,rng:step.rng,caster,target,skill,level,nowMs:step.atMs,autocast:true,repeated,emit:event=>step.events?.push(event)}))
}
