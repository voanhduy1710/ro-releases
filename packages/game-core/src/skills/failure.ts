import type {Encounter} from '../state/types.ts'
import type {FightStep} from '../fight/world.ts'

export function skillDisabled(enc:Encounter,skillId:number):boolean {return enc.disabledSkills?.includes(skillId)===true}

/** Persist the circuit breaker across save/load and emit only the first failure for this fight. */
export function disableSkill(step:FightStep,skillId:number):void {
  if(skillDisabled(step.enc,skillId)) return
  step.enc.disabledSkills=[...(step.enc.disabledSkills ?? []),skillId]
  step.events?.push({kind:'engineWarning',atMs:step.atMs,partyId:step.partyId,skillId,message:'Skill handler failed; disabled for this fight.'})
}

/** A handler failure cannot abort catch-up; costs and completed effects remain committed. */
export function runSkillHandler<T>(step:FightStep,skillId:number,use:()=>T):T|undefined {
  if(skillDisabled(step.enc,skillId)) return undefined
  const outer=step.skillId
  step.skillId=skillId
  try {return use()} catch {disableSkill(step,skillId);return undefined}
  finally {if(outer===undefined)delete step.skillId;else step.skillId=outer}
}
