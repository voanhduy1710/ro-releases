import {registerSkill,skillHandler} from '../registry.ts'
import {enemiesOf,skillCost} from '../pipeline.ts'
import {applyStatus} from '../../statuses/engine.ts'
import {statusEntry} from '../../statuses/registry.ts'
import {performSong,learned} from './songs.ts'
import '../../statuses/jobs/ensemble.ts'

// Ensembles shared by the Bard and Dancer classes. Partner, averaged level, upkeep and ending together are
// skills/performance.ts (skill.cpp:7975-8069, status.cpp:14418-14463); zones and statuses are ./songs.ts.

// ref: unit.cpp:2239-2247; skill.cpp:9607-9610 (Encore itself costs no SP), 9771-9772 (the dance at half SP),
// 9622-9623. Replays the performer's last dance at the level it was performed, through that dance's own handler.
registerSkill(305,{
  usableOn:caster=>caster.lastDance!==undefined&&learned(caster,caster.lastDance.skillId)>0,
  use(ctx){
    const {caster}=ctx
    caster.sp=Math.min(caster.maxSp,caster.sp+skillCost(ctx.skill,ctx.level,caster).sp)
    const memory=caster.lastDance,skill=memory===undefined?undefined:ctx.data.skill(memory.skillId)
    const handler=skill===undefined?undefined:skillHandler(skill.id)
    if(memory===undefined||skill===undefined||handler===undefined||learned(caster,skill.id)<=0) return
    if(skill.requires.weapons!==null&&!skill.requires.weapons.includes(caster.weapon.type)) return
    const half={...skill,requires:{...skill.requires,spCost:skill.requires.spCost.map(sp=>Math.trunc(sp/2))}}
    const cost=skillCost(half,memory.level,caster).sp
    if(caster.sp<cost) return
    handler.use({...ctx,skill,level:memory.level,target:caster})
    if(statusEntry(caster.statuses,'Dancing')?.[1].vals?.[0]===skill.id) caster.sp-=cost
  }
})

// ref: archer/lullaby.cpp:10-25 (non-RENEWAL): every 6 s unit interval each monster may fall asleep at
// (caster INT + partner INT + 100..300) x 10 per 10000 for duration2. The sleep outlasts the song (skill.cpp:7716-7718).
performSong(306,{side:'monsters',ensemble:true,tick(ctx){
  const dancing=statusEntry(ctx.caster.statuses,'Dancing')?.[1]
  const partner=ctx.enc.players.concat(ctx.enc.monsters).find(f=>f.id===dancing?.sourceId&&f!==ctx.caster)
  if(partner===undefined) return
  for(const target of enemiesOf(ctx)){
    const rate=(ctx.caster.stats.int+partner.stats.int+ctx.rng.int(100,300))*10
    applyStatus(ctx.step,target,'Sleep',{source:ctx.caster,level:ctx.level,ratePer10000:rate,durationMs:ctx.skill.duration2[ctx.level-1] ?? 0})
  }
}})
// ref: skill.cpp:5974-5975; mob.cpp:3086-3088. On every monster (unit target Enemy, NoPc).
performSong(307,{side:'monsters',ensemble:true,status:'Richmankim',vals:level=>[25+11*level]})
// ref: status.cpp:7868-7869. On every monster.
performSong(308,{side:'monsters',ensemble:true,status:'Eternalchaos'})
// ref: skill.cpp:5966-5969; status.cpp:7345-7346, 7774-7775.
performSong(309,{side:'party',ensemble:true,status:'Drumbattle',vals:level=>[(level+1)*25,(level+1)*2]})
// ref: skill.cpp:5970-5972; status.cpp:7359-7369.
performSong(310,{side:'party',ensemble:true,status:'Nibelungen',vals:level=>[(level+2)*25]})
// ref: skill.cpp:4331-4332 (BCT_ENEMY), 6548-6556; status.cpp:2196. On every non-boss monster (BossResist): it
// cannot use skills (skills/monster-ai.ts).
performSong(311,{side:'monsters',ensemble:true,status:'Rokisweil'})
// ref: skill.cpp:9936-9949.
performSong(312,{side:'party',ensemble:true,status:'Intoabyss'})
// ref: skill.cpp:5976-5979; status.cpp:4803-4818, 9906-9907.
performSong(313,{side:'party',ensemble:true,status:'Siegfried',vals:level=>[55+level*5,level*10]})
