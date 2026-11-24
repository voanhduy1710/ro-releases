import {registerStatus} from '../registry.ts'
import {applyStatus} from '../engine.ts'

/**
 * Enchant Deadly Poison (status.cpp:10892-10896, pre-renewal): vals [level, poison chance (level + 1) / 2 + 2 %,
 * damage bonus 50 x (level + 1) %]. The damage part is in combat/physical.ts (battle.cpp:3751-3752); a normal
 * attack that lands gives Deadly Poison at the chance for the skill's second duration (skill.cpp:1397-1400).
 */
registerStatus('Edp',{
  start({status}){return [status.level,Math.trunc((status.level+1)/2)+2,50*(status.level+1)]},
  onAttackLanded(ctx,hit){
    if(hit.skillId!==null) return
    const target=[...ctx.step.enc.players,...ctx.step.enc.monsters].find(f=>f.id===hit.targetId)
    if(target===undefined||target.hp<=0) return
    const chance=ctx.status.vals?.[1] ?? Math.trunc((ctx.status.level+1)/2)+2
    applyStatus(ctx.step,target,'Dpoison',{source:ctx.self,level:ctx.status.level,
      durationMs:ctx.step.data.skillByName('ASC_EDP')?.duration2[ctx.status.level-1] ?? 0,ratePer10000:chance*100})
  }
})
