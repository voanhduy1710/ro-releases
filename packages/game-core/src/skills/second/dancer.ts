import {registerSkill} from '../registry.ts'
import {registerPassive} from '../passives.ts'
import {ratioSkill} from '../generic.ts'
import {applyStatus} from '../../statuses/engine.ts'
import {performSong,learned,jokeSkill} from './songs.ts'
import '../../statuses/jobs/dancer.ts'

const LESSON=323

// ref: battle.cpp:2385-2388 (mastery +3 per level with a whip). Its dance parts are read by each dance below; the
// Renewal critical bonus (status.cpp:4529) and the Dancing walk speed (8078) do not apply.
registerPassive(LESSON,{mastery(level,_self,_target,type){return type==='Whip'?3*level:0}})

// ref: archer/slingingarrow.cpp:15 (pre-Renewal 100 - 40 + 40 x level); AllowWhenPerforming is in the data.
ratioSkill(324,{ratio:level=>60+40*level})

// ref: archer/dazzler.cpp:10-21 (10% higher base than Frost Joker), 23-27; skill.cpp:3738-3742,10871-10898.
jokeSkill(326,'Stun',100)

// ref: skill.cpp:5914-5918; status.cpp:7553-7554.
performSong(327,{side:'party',status:'Humming',vals(level,ctx){return [1+2*level+Math.trunc(ctx.caster.stats.dex/10)+learned(ctx.caster,LESSON)]}})

// ref: skill.cpp:5928-5945 (non-RENEWAL), 6562; status.cpp:8482-8483, 8084-8085. On every monster.
performSong(328,{side:'monsters',status:'Dontforgetme',vals(level,ctx){
  const lesson=learned(ctx.caster,LESSON),stats=ctx.caster.stats
  return [(5+3*level+Math.trunc(stats.dex/10)+lesson)*10,5+3*level+Math.trunc(stats.agi/10)+lesson]
}})

// ref: skill.cpp:5960-5965; status.cpp:7511-7512.
performSong(329,{side:'party',status:'Fortune',vals(level,ctx){return [(10+level+Math.trunc(ctx.caster.stats.luk/10))*10+5*learned(ctx.caster,LESSON)]}})

// ref: skill.cpp:5946-5953; status.cpp:3373-3374, 4662-4663.
performSong(330,{side:'party',status:'Service4u',vals(level,ctx){
  const lesson=learned(ctx.caster,LESSON),int=ctx.caster.stats.int
  return [15+level+Math.trunc(int/10)+Math.trunc(lesson/2),20+3*level+Math.trunc(int/10)+Math.trunc(lesson/2)]
}})

// ref: archer/winkofcharm.cpp:10-31 (pre-Renewal). On a monster: chance (caster level - target level + 40)%, for
// duration2; a player target would only be confused, which has no effect without a map, so it is not aimed at one.
// unit.cpp:2248-2253: never on a boss-class target.
registerSkill(1011,{usableOn:(_caster,target)=>target.kind==='monster'&&target.monsterClass!=='Boss',use(ctx){
  const target=ctx.target
  if(target===null||target.kind!=='monster'||target.monsterClass==='Boss') return
  applyStatus(ctx.step,target,'Winkcharm',{source:ctx.caster,level:ctx.level,ratePer10000:(ctx.caster.level-target.level+40)*100,durationMs:ctx.skill.duration2[ctx.level-1] ?? 0})
}})
