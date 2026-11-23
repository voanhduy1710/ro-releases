import {registerPassive} from '../passives.ts'
import {ratioSkill,miscDamage} from '../generic.ts'
import {enemiesOf,healFighter} from '../pipeline.ts'
import {allowUnitHit} from '../zones.ts'
import {performSong,learned,songTargets,jokeSkill} from './songs.ts'
import '../../statuses/jobs/bard.ts'

const LESSON=315
const SHOOTERS=new Set(['Bow','Revolver','Rifle','Gatling','Shotgun','Grenade'])

// ref: battle.cpp:2381-2384 (mastery +3 per level with an instrument). Its song parts are read by each song below;
// its Dancing walk speed (status.cpp:8078) has no place in a fight without a map.
registerPassive(LESSON,{mastery(level,_self,_target,type){return type==='Musical'?3*level:0}})

// ref: archer/melodystrike.cpp:15 (pre-Renewal 100 - 40 + 40 x level); AllowWhenPerforming is in the data.
ratioSkill(316,{ratio:level=>60+40*level})

// ref: battle.cpp:6398-6401 (BF_MISC 30 + 10 x level + level x Musical Lessons); unitsetting archer/unchainedserenade.cpp
// :26-31; skill.cpp:7148-7150. Every monster in the fight, on the unit's 3 s interval (NoOverlap per target).
performSong(317,{side:'monsters',tick(ctx){
  for(const target of enemiesOf(ctx)) if(allowUnitHit(ctx,target))miscDamage(ctx,target,30+10*ctx.level+ctx.level*learned(ctx.caster,LESSON))
}})

// ref: archer/unbarringoctave.cpp:10-20,22-26; skill.cpp:3738-3742,10871-10898.
jokeSkill(318,'Freeze',0)

// ref: skill.cpp:5906-5912; status.cpp:7633-7634,7729-7730.
performSong(319,{side:'party',status:'Whistle',vals(level,ctx){
  const lesson=learned(ctx.caster,LESSON),stats=ctx.caster.stats
  return [level+Math.trunc(stats.agi/10)+Math.trunc(lesson/2),Math.trunc((level+1)/2)+Math.trunc(stats.luk/30)+Math.trunc(lesson/5)]
}})

// ref: skill.cpp:5954-5959; status.cpp:8453-8467 (players holding a bow or gun gain nothing).
performSong(320,{side:'party',status:'Assncros',vals(level,ctx,target){
  const rate=(Math.trunc(learned(ctx.caster,LESSON)/2)+5+level+Math.trunc(ctx.caster.stats.agi/20))*10
  return [target.kind==='player'&&SHOOTERS.has(target.weapon.type)?0:rate]
}})

// ref: skill.cpp:5919-5927. Cast and after-cast delay reductions in percent; pipeline.ts applies them.
performSong(321,{side:'party',status:'Poembragi',vals(level,ctx){
  const lesson=learned(ctx.caster,LESSON),stats=ctx.caster.stats
  return [3*level+Math.trunc(stats.dex/10)+lesson,(level<10?3*level:50)+Math.trunc(stats.int/5)+2*lesson]
}})

// ref: status.cpp:12500-12507 (max HP rate); skill.cpp:533-537,7152-7166 (heal every 6 s unit interval, no heal
// bonuses: skill.cpp:670,735). The heal is a real in-fight heal, as Sanctuary's, so no rest-rate translation.
performSong(322,{side:'party',status:'Appleidun',
  vals(level,ctx){return [5+2*level+Math.trunc(ctx.caster.stats.vit/10)+Math.trunc(learned(ctx.caster,LESSON)/2)]},
  tick(ctx){
    const heal=30+5*ctx.level+Math.trunc(ctx.caster.stats.vit/2)+5*learned(ctx.caster,LESSON)
    for(const target of songTargets(ctx)) healFighter(ctx,target,heal)
  }})
