import {registerStatus,statusEntry,type StatusContext} from '../registry.ts'
import {applyStatus} from '../engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import type {Combatant} from '../../state/types.ts'

function fighterById(ctx:StatusContext,id:string|null|undefined):Combatant|undefined {
  if(id==null) return undefined
  return ctx.step.enc.players.find(fighter=>fighter.id===id) ?? ctx.step.enc.monsters.find(fighter=>fighter.id===id)
}

// ref: status.cpp:11127-11129 (val2 = 75 + 25 x level), 7509-7510 (critical, in tenths); the SP lock is in rules/rest.ts.
registerStatus('Explosionspirits',{modify(status,self){self.critical+=75+25*status.level}})

// ref: status.cpp:7760-7764 (DEF 90), 7930-7934 (MDEF 90), 8491-8492 (aspd_rate + 250); NoCast from the status data;
// the hard defence it keeps against many attackers is in combat/defense.ts (battle.cpp:4786). Late, so 90 is final.
registerStatus('Steelbody',{
  priority:100,
  modify(_status,self){self.def=90;self.mdef=90},
  aspdRate:()=>({add:250})
})

// ref: battle.cpp:7243-7264: a normal attack from a non-Boss attacker (a player, or one within 2 cells: a monster stands
// at its own reach here) is caught. Both are locked for the wait level's second duration: the Monk at the wait level,
// the attacker at its own Blade Stop level (5 for a monster). The attack shows as a miss.
registerStatus('Bladestop_Wait',{
  onNormalAttack({step,self,name,status},source){
    if(source.monsterClass==='Boss'||(source.kind!=='player'&&source.attackRangeCells>2)) return false
    const durationMs=step.data.skill(269)?.duration2[status.level-1] ?? 0
    endStatuses(step,self,[name])
    const sourceLevel=source.kind==='player'?(source.skills?.[269] ?? 0):5
    if(!applyStatus(step,source,'Bladestop',{source:self,level:sourceLevel,durationMs,ratePer10000:10000})) return false
    applyStatus(step,self,'Bladestop',{source,level:status.level,durationMs,ratePer10000:10000})
    return true
  }
})

// ref: status.cpp:13618-13630: ending one side's lock ends the partner's. The skills allowed under it by level are in
// skills/pipeline.ts (status.cpp:2122-2142); NoAttack and the rest come from the status data.
registerStatus('Bladestop',{
  end(ctx){
    const partner=fighterById(ctx,ctx.status.sourceId)
    if(partner!==undefined&&statusEntry(partner.statuses,'Bladestop')?.[1].sourceId===ctx.self.id) endStatuses(ctx.step,partner,['Bladestop'])
  }
})

// ref: status.cpp:11531-11548: the window in which the next combo skill may follow (vals[0] = the skill that opened it,
// skill.cpp:2398-2525); read by the combo skills' usableOn in skills/second/monk.ts and champion.ts.
registerStatus('Combo',{})

// ref: asurastrike.cpp:29; status.cpp:5416-5427: no natural SP for five minutes, read by rules/rest.ts.
registerStatus('Extremityfist',{})
