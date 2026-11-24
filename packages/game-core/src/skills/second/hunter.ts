import {registerPassive as markPassive,registerSkill,type SkillContext} from '../registry.ts'
import {registerPassive,registerNormalHitEffect} from '../passives.ts'
import {ratioSkill,trapSkill,miscDamage} from '../generic.ts'
import {enemiesOf,weaponHit} from '../pipeline.ts'
import {knockBack} from '../zones.ts'
import {alliesInArea} from '../area.ts'
import {applyStatus} from '../../statuses/engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import {tuning} from '../../tuning.ts'
import type {Combatant} from '../../state/types.ts'
import type {FightStep} from '../../fight/world.ts'
// Ankle (snare hold) is registered once, in statuses/jobs/lord-knight.ts (delayApproach); Ankle Snare reuses it.
import '../../statuses/jobs/lord-knight.ts'

const BLITZ=129,STEEL_CROW=128,FALCON=127

// ref: battle.cpp:2302-2306 (battle_calc_attack_masteries). Doram is not a race in this game.
registerPassive(126,{mastery:(level,_self,target)=>target.race==='Insect'||target.race==='Brute'?4*level:0})
// Falcon Mastery: the falcon is the rental of skills/pipeline.ts (`requires.state === 'Falcon'`, plan rentalsFree).
markPassive(FALCON)
// Steel Crow: read by the Blitz Beat / Falcon Assault formula below (battle.cpp:6380-6381).
markPassive(STEEL_CROW)

/** ref: battle.cpp:6374-6387 (pre-renewal): one hit of Blitz Beat, before the hit count multiplies it. */
export function blitzBase(caster:Combatant):number {
  const crow=caster.skills?.[STEEL_CROW] ?? 0
  return (Math.trunc(caster.stats.dex/10)+Math.trunc(caster.stats.int/2)+crow*3+40)*2
}

// ref: blitzbeat.cpp (SkillImplRecursiveDamageSplash, skill_impl.cpp:87-151); battle.cpp:6374-6394. A cast by hand
// hits every monster (plan area rule) at full damage; only the automatic cast splits (NK_SPLASHSPLIT when mflag > 1).
registerSkill(BLITZ,{use(ctx){
  for(const target of enemiesOf(ctx)) miscDamage(ctx,target,blitzBase(ctx.caster))
}})

// ref: skill.cpp:1342-1360. A bow, a falcon (plan rentalsFree with Falcon Mastery) and rnd()%1000 <= LUK*10/3+1;
// the level is the learned one capped at (job level + 9) / 10. battle.cpp:6385-6386 and 6582-6587: the damage
// is divided by the number of enemies in the splash (every monster in the fight, plan area rule).
registerNormalHitEffect(BLITZ,(learned,step,self,target)=>{
  if(self.weapon.type!=='Bow'||!tuning.rentalsFree||(self.skills?.[FALCON] ?? 0)<=0) return
  if(step.rng.int(0,999)>Math.trunc(self.stats.luk*10/3)+1) return
  const jobLevel=step.world?.character(self.id)?.jobLevel
  if(jobLevel===undefined) return
  const skill=step.data.skill(BLITZ)
  if(skill===undefined) return
  const level=Math.min(learned,Math.trunc((jobLevel+9)/10))
  const ctx=contextFor(step,self,target,skill,level)
  const enemies=enemiesOf(ctx)
  const split=Math.max(1,enemies.length)
  for(const enemy of enemies) miscDamage(ctx,enemy,Math.trunc(blitzBase(self)/split))
})

function contextFor(step:FightStep,caster:Combatant,target:Combatant,skill:SkillContext['skill'],level:number):SkillContext {
  return {step,enc:step.enc,data:step.data,rng:step.rng,caster,target,skill,level,nowMs:step.atMs,emit:event=>step.events?.push(event)}
}

// ref: battle.cpp:6363-6371 (pre-renewal): the reference works these in double precision and truncates the end.
const landMine=(level:number,ctx:SkillContext)=>Math.trunc(level*(ctx.caster.stats.dex+75.0)*(100.0+ctx.caster.stats.int)/100.0)
const blastMine=(level:number,ctx:SkillContext)=>Math.trunc(level*(ctx.caster.stats.dex/2.0+50.0)*(100.0+ctx.caster.stats.int)/100.0)
const claymore=(level:number,ctx:SkillContext)=>Math.trunc(level*(ctx.caster.stats.dex/2.0+75.0)*(100.0+ctx.caster.stats.int)/100.0)

// Traps (skill.cpp:6970-7110 skill_unit_onplace_timer, 11341-11466 skill_trap_splash). The data's splash decides
// one target (0) or every monster (plan area rule). Plan: each trap goes off tuning.trapArmMs after placing.
// ref: skidtrap.cpp; skill.cpp:6976-6993 (knock-back; the pre-renewal monster unlock has no meaning here).
trapSkill(115,{area:false,effect:(ctx,target)=>knockBack(ctx.step,target,ctx.skill.knockback[ctx.level-1] ?? 0)})
// ref: landmine.cpp:18-20 (Stun 10%, duration2).
trapSkill(116,{area:false,damage:landMine,inflict:{status:'Stun',ratePer10000:()=>1000}})
// ref: anklesnare.cpp; skill.cpp:6995-7035. Rate 10000 with SCSTART_NORATEDEF; bosses a fifth (pre-renewal),
// then shortened by AGI, never below 30 × (caster level + 100).
trapSkill(117,{area:false,effect(ctx,target){
  const mob=target.mobId===null?undefined:ctx.data.mob(target.mobId)
  let ms=ctx.skill.duration2[ctx.level-1] ?? 0
  if(mob?.immunities.statusEffects===true) ms=Math.trunc(ms/5)
  ms=Math.max(Math.trunc(ms*target.stats.agi/-200)+ms,30*(ctx.caster.level+100))
  applyStatus(ctx.step,target,'Ankle',{source:ctx.caster,level:ctx.level,durationMs:ms,ratePer10000:10000,noRateDef:true,noTickDef:true})
}})
// ref: shockwavetrap.cpp:18-20; status.cpp:1925-1934 (status_percent_damage on SP: max SP × rate / 100, at least 1).
trapSkill(118,{area:false,effect(ctx,target){
  const drain=Math.max(1,Math.trunc(target.maxSp*(15*ctx.level+5)/100))
  target.sp=Math.max(0,target.sp-drain)
}})
// ref: sandman.cpp:18-20; skill.cpp:11370-11372 (every enemy in the splash gets the Sleep roll).
trapSkill(119,{area:true,inflict:{status:'Sleep',ratePer10000:level=>(10*level+40)*100}})
// ref: flasher.cpp:18-20; skill.cpp:7072-7075 (no effect on plant bosses). Splash 0 in the data: one target.
trapSkill(120,{area:false,inflict:{status:'Blind',ratePer10000:()=>10000},triggers:(ctx,target)=>{
  const mob=target.mobId===null?undefined:ctx.data.mob(target.mobId)
  return !(mob?.class==='Boss'&&target.race==='Plant')
}})
// ref: freezingtrap.cpp:18-22; a 100% weapon attack (no ratio of its own), Freeze only on a hit (skill.cpp:1335).
trapSkill(121,{area:true,effect(ctx,target){
  if(weaponHit(ctx,target,{ratioPercent:100})>0&&target.hp>0)
    applyStatus(ctx.step,target,'Freeze',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration2[ctx.level-1] ?? 0,ratePer10000:10000})
}})
trapSkill(122,{area:true,damage:blastMine})
trapSkill(123,{area:true,damage:claymore})

// ref: detect.cpp:11-17; status.cpp:15249-15255 (SC_SIGHT ends Hiding and Cloaking of every character in the
// area, own side included). Splash 3 (7×7): every monster and, by the plan's ally rule, the whole party.
registerSkill(130,{use(ctx){
  for(const fighter of [...enemiesOf(ctx),...alliesInArea(ctx.enc,ctx.caster,tuning.allyPartyRadius)])
    endStatuses(ctx.step,fighter,Object.keys(fighter.statuses).filter(name=>name.toLowerCase()==='hiding'||name.toLowerCase()==='cloaking'))
}})

// ref: phantasmicarrow.cpp:11-17 (pre-renewal +50%); knock-back 3 from the data. Quest skill (plan questSkillsFree).
ratioSkill(1009,{ratio:()=>150})
