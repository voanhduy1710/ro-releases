import {registerSkill} from '../registry.ts'
import {weaponHit} from '../pipeline.ts'
import {knockBack,placeZone,registerZone} from '../zones.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import type {Combatant} from '../../state/types.ts'
import {comboDelay,comboHit,comboOf,comboSkillDelay,comboTarget,durationOf,endCombo,MAX_SPHERES,startCombo} from './monk.ts'
import {addSphere} from '../spheres.ts'

const ASURA=271,COMBO_FINISH=273,TIGER_FIST=371,CHAIN_CRUSH=372
const learned=(fighter:Combatant,skillId:number)=>(fighter.skills?.[skillId] ?? 0)>0
const spheres=(fighter:Combatant)=>fighter.spheres ?? 0

// ref: ragingpalmstrike.cpp:14-29 (200 + 100 x level, landing 1000 ms + one swing after the cast: a timer skill,
// skill.cpp:3875-3885); knock-back 3 from the skill data when it deals damage. Needs Fury (skill data).
registerZone(370,{tick(ctx){
  const target=ctx.target
  if(target===null||target.hp<=0||ctx.caster.hp<=0) return
  if(weaponHit(ctx,target,{ratioPercent:100+100+100*ctx.level})>0) knockBack(ctx.step,target,ctx.skill.knockback[ctx.level-1] ?? 0)
  endCombo(ctx)
}})
registerSkill(370,{use(ctx){
  const target=ctx.target
  if(target===null) return
  const landsAtMs=ctx.nowMs+1000+ctx.caster.attackMotionMs
  placeZone(ctx.step,{skillId:370,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'one',
    targetId:target.id,row:null,endsAtMs:landsAtMs,tickMs:null,nextTickAtMs:landsAtMs,hitsLeft:null})
}})

// ref: glacierfist.cpp:13-32 (100 - 60 + 100 x level; Ankle Snare at (1 + level) x 10% for the longer of
// base x AGI / -200 + base and 15 x (base level + 100), base / 5 on status-immune targets); skill.cpp:8435-8447 (pre-renewal:
// after Combo Finish or Chain Crush), 2463-2468 (opens Chain Crush with two spheres left), 10401-10413 (combo delay).
registerSkill(TIGER_FIST,{
  usableOn:caster=>comboOf(caster)===COMBO_FINISH||comboOf(caster)===CHAIN_CRUSH,
  delayMs:(caster,_level,listed)=>comboDelay(caster,listed),
  use(ctx){
    const caster=ctx.caster,target=comboTarget(ctx)
    const dealt=target===null?0:weaponHit(ctx,target,{ratioPercent:100-60+100*ctx.level})
    endCombo(ctx)
    if(target===null) return
    if(dealt>0&&target.hp>0){
      const mob=target.mobId===null?undefined:ctx.data.mob(target.mobId)
      let base=ctx.skill.duration1[ctx.level-1] ?? 0
      if(mob?.immunities.statusEffects===true) base=Math.trunc(base/5)
      const durationMs=Math.max(Math.trunc(base*target.stats.agi/-200)+base,15*(caster.level+100))
      applyStatus(ctx.step,target,'Ankle',{source:caster,level:0,durationMs,ratePer10000:(1+ctx.level)*1000})
    }
    if(caster.hp>0&&learned(caster,CHAIN_CRUSH)&&spheres(caster)>=2) startCombo(ctx.step,caster,TIGER_FIST,ctx.level,comboSkillDelay(ctx))
  }
})

// ref: chaincrushcombo.cpp:13-22 (100 + 300 + 100 x level); skill.cpp:8448-8453 (after Combo Finish or Tiger Fist),
// 2469-2480 (opens Asura Strike with a sphere under Fury, else, pre-renewal, Tiger Fist with a sphere), 10401-10413.
registerSkill(CHAIN_CRUSH,{
  usableOn:caster=>comboOf(caster)===COMBO_FINISH||comboOf(caster)===TIGER_FIST,
  delayMs:(caster,_level,listed)=>comboDelay(caster,listed),
  use(ctx){
    const target=comboHit(ctx,100+300+100*ctx.level)
    const caster=ctx.caster
    if(target===null||caster.hp<=0) return
    if((learned(caster,ASURA)&&spheres(caster)>=1&&hasStatus(caster,'Explosionspirits'))||(learned(caster,TIGER_FIST)&&spheres(caster)>=1))
      startCombo(ctx.step,caster,CHAIN_CRUSH,ctx.level,comboSkillDelay(ctx))
  }
})

// ref: zen.cpp:13-23: five pc_addspiritball calls, each for the skill's duration with a limit of five.
registerSkill(401,{use(ctx){for(let i=0;i<MAX_SPHERES;i++)addSphere(ctx.caster,ctx.nowMs,durationOf(ctx),MAX_SPHERES)}})
