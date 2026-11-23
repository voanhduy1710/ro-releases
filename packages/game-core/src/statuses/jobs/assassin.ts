import type {Combatant} from '../../state/types.ts'
import type {FightStep} from '../../fight/world.ts'
import type {SkillContext} from '../../skills/registry.ts'
import {registerStatus,type StatusContext} from '../registry.ts'
import {applyStatus} from '../engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {skillHandler} from '../../skills/registry.ts'
import {enemiesOf,weaponHit} from '../../skills/pipeline.ts'

function fighter(step:FightStep,id:string|null|undefined):Combatant|undefined {
  return id==null?undefined:[...step.enc.players,...step.enc.monsters].find(f=>f.id===id)
}
/** A skill context for an effect a status starts on its own (autocasts, delayed blasts). */
export function statusSkillContext(step:FightStep,caster:Combatant,target:Combatant,aegisName:string,level:number):SkillContext|null {
  const skill=step.data.skillByName(aegisName)
  if(skill===undefined) return null
  return {step,enc:step.enc,data:step.data,rng:step.rng,caster,target,skill,level,nowMs:step.atMs,emit:event=>step.events?.push(event)}
}
function poison(ctx:StatusContext,target:Combatant,ratePer10000:number,durationMs:number,level=ctx.status.level):void {
  if(target.hp>0)applyStatus(ctx.step,target,'Poison',{source:ctx.self,level,durationMs,ratePer10000})
}

// ref: status.cpp:10934-10935 (val2 = 250 + 50 x level per 10,000), 8854-8855 (weapon element Poison);
// skill.cpp:1393-1396: a normal attack that lands poisons for the skill's second duration, with resistance.
registerStatus('EncPoison',{
  modify(_status,self){self.weapon={...self.weapon,element:'Poison'}},
  onAttackLanded(ctx,hit){
    if(hit.skillId!==null) return
    const target=fighter(ctx.step,hit.targetId)
    const duration=ctx.step.data.skillByName('AS_ENCHANTPOISON')?.duration2[ctx.status.level-1] ?? 0
    if(target!==undefined) poison(ctx,target,250+50*ctx.status.level,duration)
  }
})

/**
 * ref: status.cpp:10906-10910: vals = [Envenom autocasts left (level / 2), chance 50, mode, learned level].
 * Mode 0 blocks the next normal attack of a Poison attacker and turns to mode 1 (battle.cpp:7232-7242); in mode 1 the
 * holder's next normal attack gains 30% per learned level and poisons at 50%, then the status ends
 * (battle.cpp:4435-4445). Any weapon hit taken rolls 50% for an Envenom 5 autocast at the attacker, each roll using
 * one charge (battle.cpp:5196-5205).
 */
registerStatus('PoisonReact',{
  start({self,status}){return [Math.trunc(status.level/2),50,0,self.skills?.[139] ?? status.level]},
  normalRatioBonus(status){return status.vals?.[2]===1?30*(status.vals[3] ?? status.level):0},
  onNormalAttack(ctx,source){
    const vals=ctx.status.vals ?? []
    const poisonous=source.kind==='player'?source.weapon.element==='Poison':source.element==='Poison'||source.weapon.element==='Poison'
    if(vals[2]!==0||!poisonous) return false
    ctx.self.statuses={...ctx.self.statuses,[ctx.name]:{...ctx.status,vals:[vals[0] ?? 0,vals[1] ?? 50,1,vals[3] ?? ctx.status.level]}}
    return true
  },
  onDamageTaken(ctx,hit){
    const source=fighter(ctx.step,hit.sourceId),vals=ctx.status.vals ?? []
    if(hit.kind!=='weapon'||hit.amount<=0||source===undefined||!ctx.step.rng.chance((vals[1] ?? 50)*100)) return hit
    const envenom=statusSkillContext(ctx.step,ctx.self,source,'TF_POISON',5)
    if(envenom!==null&&source.hp>0) skillHandler(envenom.skill.id)?.use(envenom)
    const left=(vals[0] ?? 0)-1,current=ctx.self.statuses[ctx.name]
    if(left<=0) endStatuses(ctx.step,ctx.self,[ctx.name])
    else if(current!==undefined) ctx.self.statuses={...ctx.self.statuses,[ctx.name]:{...current,vals:[left,...(current.vals ?? []).slice(1)]}}
    return hit
  },
  onAttackLanded(ctx,hit){
    if(hit.skillId!==null||ctx.status.vals?.[2]!==1) return
    const target=fighter(ctx.step,hit.targetId)
    const duration=ctx.step.data.skillByName('AS_POISONREACT')?.duration2[ctx.status.level-1] ?? 0
    if(target!==undefined) poison(ctx,target,(ctx.status.vals[1] ?? 50)*100,duration)
    endStatuses(ctx.step,ctx.self,[ctx.name])
  }
})

/**
 * Venom Splasher's countdown (status.cpp:13666-13673, 14528-14538): on running out (not on death or removal) the
 * caster's blast hits every enemy around the target, which here is every enemy (plan area rule): 500 + 50 x level
 * + 20 x Poison React level percent (venomsplasher.cpp:21-24), never missing (battle.cpp:3246, IgnoreFlee),
 * poisoning at 100% for the second duration (venomsplasher.cpp:61-63).
 */
registerStatus('Splasher',{
  end(ctx,reason){
    if(reason!=='expired') return
    const caster=fighter(ctx.step,ctx.status.sourceId)
    if(caster===undefined||caster.hp<=0) return
    const blast=statusSkillContext(ctx.step,caster,ctx.self,'AS_SPLASHER',ctx.status.level)
    if(blast===null) return
    const ratioPercent=500+50*blast.level+(caster.kind==='player'?20*(caster.skills?.[139] ?? 0):0)
    for(const target of enemiesOf(blast)){
      const outcome={hit:false}
      weaponHit(blast,target,{ratioPercent,ignoreFlee:true,outcome})
      if(outcome.hit&&target.hp>0)applyStatus(ctx.step,target,'Poison',{source:caster,level:blast.level,durationMs:blast.skill.duration2[blast.level-1] ?? 0,ratePer10000:10000})
    }
  }
})
