import {registerSkill,type SkillContext} from '../registry.ts'
import {registerAttackReplacement,registerPassive} from '../passives.ts'
import {afterCastDelayMs,enemiesOf,FASTEST_SWING_MS,skillCost,sphereCost,weaponHit} from '../pipeline.ts'
import {addSphere,paySpheres,restoreSpheres} from '../spheres.ts'
import {knockBack} from '../zones.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {statusEntry} from '../../statuses/registry.ts'
import {endStatuses,startStatus} from '../../fight/status-changes.ts'
import {pickTarget} from '../../fight/targeting.ts'
import type {Combatant} from '../../state/types.ts'
import type {FightStep} from '../../fight/world.ts'
import '../../statuses/jobs/monk.ts'

/** The most spirit spheres a fighter holds (pc_addspiritball's MAX_SPIRITBALL cap for the jobs here). */
export const MAX_SPHERES=5
const TRIPLE_ATTACK=263,CHAIN_COMBO=272,COMBO_FINISH=273,ASURA=271
const TIGER_FIST=371,CHAIN_CRUSH=372

/** The skill whose combo window the fighter is in (SC_COMBO val1), if any. */
export function comboOf(fighter:Combatant):number|undefined {
  return statusEntry(fighter.statuses,'Combo')?.[1].vals?.[0]
}
const learned=(fighter:Combatant,skillId:number)=>(fighter.skills?.[skillId] ?? 0)>0
const spheres=(fighter:Combatant)=>fighter.spheres ?? 0
/** skill_get_time of the skill used: how long the spheres it makes last. */
export const durationOf=(ctx:SkillContext)=>ctx.skill.duration1[ctx.level-1] ?? 0

/** ref: skill.cpp:10401-10413: the combo skills' delay is (listed, or 1000 when none) - (4 x AGI + 2 x DEX), before gear. */
export function comboDelay(caster:Combatant,listed:number):number {
  return (listed===0?1000:listed)-(4*caster.stats.agi+2*caster.stats.dex)
}

/**
 * Opens the window for the next combo skill (skill_combo, skill.cpp:2510-2516; status.cpp:11531-11548): it lasts the
 * longer of one swing and the skill's delay, plus 300 ms, and no normal attack comes before it closes.
 */
export function startCombo(step:FightStep,caster:Combatant,skillId:number,level:number,delayMs:number):void {
  const durationMs=Math.max(caster.attackMotionMs,delayMs)+300
  startStatus(step,caster,'Combo',{level,endsAtMs:step.atMs+durationMs,sourceId:caster.id,vals:[skillId]})
  caster.attackReadyAtMs=Math.max(caster.attackReadyAtMs ?? 0,step.atMs+durationMs)
}

/** A skill attack of the caster ends the combo window it was in, once its damage is done (skill_combo from skill_attack, skill.cpp:2410-2430). */
export function endCombo(ctx:SkillContext):void {endStatuses(ctx.step,ctx.caster,['Combo'])}

/**
 * The enemy a combo skill strikes: the one it was aimed at while that one lives (the locked monster under Blade Stop,
 * skill.cpp:8423-8428), else the caster's current enemy (target_id 0 = the auto-target, skill.cpp:2398-2525).
 */
export function comboTarget(ctx:SkillContext):Combatant|null {
  const aimed=ctx.target
  return aimed!==null&&aimed!==undefined&&aimed!==ctx.caster&&aimed.hp>0?aimed:pickTarget(ctx.enc,ctx.caster,ctx.data)
}

/** A combo skill: strikes `comboTarget`, ending the window it was used in after the hit. Returns the enemy hit, or null. */
export function comboHit(ctx:SkillContext,ratioPercent:number):Combatant|null {
  const target=comboTarget(ctx)
  if(target!==null) weaponHit(ctx,target,{ratioPercent})
  endCombo(ctx)
  return target
}
/** The delay this combo skill set, which the window it opens lasts at least. */
export function comboSkillDelay(ctx:SkillContext):number {return afterCastDelayMs(ctx.caster,ctx.skill,ctx.level)}

// ref: battle.cpp:2378-2381: +3 per level with bare fists or a knuckle, at the mastery step.
registerPassive(259,{mastery(level,_self,_target,type){return type==='Fist'||type==='Knuckle'?3*level:0}})
// ref: status.cpp:5328-5342; translated into the rest share in rules/rest.ts (tuning.spiritualCadenceRestBonusBasisPointsPerLevel).
registerPassive(260,{})
// ref: status.cpp:4518-4519: flee + 3 x level / 2.
registerPassive(265,{modify(self,level){self.flee+=(3*level)>>1}})

// ref: battle.cpp:7267-7285: (30 - level)% of normal attacks become Triple Attack, 100 + 20 x level shown as 3 hits
// (skills/acolyte/ragingtrifectablow.cpp). Skills wait its combo delay (skill_delayfix, skill.cpp:10401-10413), and it
// opens the Chain Combo window when Chain Combo is learned (skill.cpp:2433-2438), even on a miss.
registerPassive(TRIPLE_ATTACK,{})
registerAttackReplacement(TRIPLE_ATTACK,(level,step,self,target)=>{
  if(step.rng.int(0,99)>=30-level) return false
  const skill=step.data.skill(TRIPLE_ATTACK)
  if(skill===undefined) return false
  const ctx:SkillContext={step,enc:step.enc,data:step.data,rng:step.rng,caster:self,target,skill,level,nowMs:step.atMs,emit:event=>step.events?.push(event)}
  const delayMs=afterCastDelayMs(self,{...skill,afterCastDelay:skill.afterCastDelay.map(()=>comboDelay(self,0))},level)
  weaponHit(ctx,target,{ratioPercent:100+20*level})
  endCombo(ctx)
  if(self.hp<=0) return true
  const free=step.atMs+Math.max(delayMs,self.attackMotionMs+FASTEST_SWING_MS)
  if(learned(self,CHAIN_COMBO)&&pickTarget(step.enc,self,step.data)!==null) startCombo(step,self,TRIPLE_ATTACK,level,delayMs)
  step.enc.next[self.id]=Math.max(step.enc.next[self.id] ?? 0,free)
  return true
})

// ref: summonspiritsphere.cpp:13-22 (one sphere for the skill's duration, pc_addspiritball); skill.cpp:8407-8411
// (fails at the level's number of spheres).
registerSkill(261,{
  usableOn:(caster,_target,_enc,level)=>spheres(caster)<(level ?? MAX_SPHERES),
  use(ctx){if(spheres(ctx.caster)<ctx.level)addSphere(ctx.caster,ctx.nowMs,durationOf(ctx),ctx.level)}
})

// ref: absorbspiritsphere.cpp:14-41: on oneself, 7 SP per sphere taken back; on a monster that is not status immune,
// a 20% chance of 2 x its level in SP; nothing on anyone else.
registerSkill(262,{
  usableOn:(caster,target)=>target===caster||target.kind==='monster',
  use(ctx){
    const target=ctx.target ?? ctx.caster
    let gained=0
    if(target===ctx.caster){gained=7*spheres(ctx.caster);paySpheres(ctx.caster,spheres(ctx.caster))}
    else if(target.kind==='monster'){
      const mob=target.mobId===null?undefined:ctx.data.mob(target.mobId)
      if(mob?.immunities.statusEffects!==true&&ctx.rng.int(0,99)<20) gained=2*target.level
    }
    ctx.caster.sp=Math.min(ctx.caster.maxSp,ctx.caster.sp+gained)
  }
})

// ref: battle.cpp:3393-3418,3600-3635 (no mastery, refine, sphere or attack% bonus), skills/acolyte/occultimpaction.cpp
// (100 + 75 x level; damage x 2 x (DEF + VIT DEF) / 100 unless defence is ignored: SkillUse.pierceFactor); ends Blade Stop.
registerSkill(266,{use(ctx){
  if(ctx.target!==null) weaponHit(ctx,ctx.target,{ratioPercent:100+75*ctx.level,ignoreFlee:true,extra:{pierceFactor:2}})
  endCombo(ctx)
  endStatuses(ctx.step,ctx.caster,['Bladestop'])
}})

// ref: throwspiritsphere.cpp:15-49 (100 + 50 x level, one hit per sphere paid, ends Blade Stop); skill.cpp:9986-10019
// (pays up to level spheres, as many as are held); unit.cpp:2380-2384 (cast + cast x spheres); battle.cpp:3611-3616
// ((hits + spheres left) x 3 sphere damage).
registerSkill(267,{
  sphereCost:(caster,level,listed)=>spheres(caster)>0?Math.min(level,spheres(caster)):listed,
  castMs:(caster,level,ms)=>caster.kind==='player'?ms+ms*Math.min(level,spheres(caster)):ms,
  use(ctx){
    const paid=ctx.spheresPaid ?? 0
    if(ctx.target!==null&&paid>0) weaponHit(ctx,ctx.target,{ratioPercent:100+50*ctx.level,hits:paid,extra:{sphereDamage:(paid+spheres(ctx.caster))*3}})
    endCombo(ctx)
    endStatuses(ctx.step,ctx.caster,['Bladestop'])
  }
})

// ref: skill_factory_acolyte.cpp (status skills); statuses/jobs/monk.ts.
registerSkill(268,{use(ctx){applyStatus(ctx.step,ctx.caster,'Steelbody',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration1[ctx.level-1] ?? 0,ratePer10000:10000})}})
registerSkill(269,{use(ctx){applyStatus(ctx.step,ctx.caster,'Bladestop_Wait',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration1[ctx.level-1] ?? 0,ratePer10000:10000})}})
registerSkill(270,{use(ctx){applyStatus(ctx.step,ctx.caster,'Explosionspirits',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration1[ctx.level-1] ?? 0,ratePer10000:10000})}})

// ref: asurastrike.cpp:16-61 (100 + 700 + 10 x SP left after its 1 SP; then SP 0, five minutes of Extremityfist, Fury
// and Blade Stop end); battle.cpp:4493,5467 (+ 250 + 150 x level right after the ratio: SkillUse.constantAddition);
// skill.cpp:8457-8478 (under a combo only after Combo Finish or Chain Crush), 9997-10019 (spheres: one less under
// Blade Stop, 4 after Combo Finish, all held after Chain Crush); unit.cpp:2387-2393 (no cast in those combos).
registerSkill(ASURA,{
  usableOn(caster){
    if(hasStatus(caster,'Bladestop')) return true
    const combo=comboOf(caster)
    return combo===undefined||combo===COMBO_FINISH||combo===CHAIN_CRUSH
  },
  sphereCost(caster,_level,listed){
    if(hasStatus(caster,'Bladestop')) return listed-1
    const combo=comboOf(caster)
    if(combo===COMBO_FINISH) return 4
    if(combo===CHAIN_CRUSH) return Math.max(spheres(caster),1)
    return listed
  },
  // unit.cpp:2386-2391: casttime = -1 after Combo Finish or Chain Crush Combo (a forced instant cast).
  castMs(caster,_level,ms){const combo=comboOf(caster);return combo===COMBO_FINISH||combo===CHAIN_CRUSH?-1:ms},
  use(ctx){
    if(ctx.target!==null)
      weaponHit(ctx,ctx.target,{ratioPercent:Math.min(500000,100+700+10*ctx.caster.sp),ignoreFlee:true,extra:{constantAddition:250+150*ctx.level}})
    endCombo(ctx)
    ctx.caster.sp=0
    applyStatus(ctx.step,ctx.caster,'Extremityfist',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration1[ctx.level-1] ?? 0,ratePer10000:10000})
    endStatuses(ctx.step,ctx.caster,['Explosionspirits','Bladestop'])
  },
  // ref: skill.cpp:5187-5196: a player's Asura that fails to land (but not from Wall of Fog) still takes its SP and
  // spheres (skill_consume_requirement), sets SP to 0, starts Extremityfist and ends Fury and Blade Stop.
  castFailed(step,caster,skill,level){
    if(caster.kind!=='player'||hasStatus(caster,'Fogwall')) return
    const cost=sphereCost(caster,skill,level)
    paySpheres(caster,cost<0?spheres(caster):cost)
    caster.sp=0
    applyStatus(step,caster,'Extremityfist',{source:caster,level,durationMs:skill.duration1[level-1] ?? 0,ratePer10000:10000})
    endStatuses(step,caster,['Explosionspirits','Bladestop'])
  }
})

// ref: skills/acolyte/ragingquadrupleblow.cpp (150 + 50 x level shown as 4 hits, ends Blade Stop); skill.cpp:8423-8434
// (only under Blade Stop or right after Triple Attack), 2440-2445 (opens Combo Finish with one sphere left).
registerSkill(CHAIN_COMBO,{
  usableOn:caster=>hasStatus(caster,'Bladestop')||comboOf(caster)===TRIPLE_ATTACK,
  delayMs:(caster,_level,listed)=>comboDelay(caster,listed),
  use(ctx){
    const target=comboHit(ctx,150+50*ctx.level)
    endStatuses(ctx.step,ctx.caster,['Bladestop'])
    if(target!==null&&ctx.caster.hp>0&&learned(ctx.caster,COMBO_FINISH)&&spheres(ctx.caster)>=1)
      startCombo(ctx.step,ctx.caster,CHAIN_COMBO,ctx.level,comboSkillDelay(ctx))
  }
})

// ref: skills/acolyte/ragingthrust.cpp (240 + 60 x level; the splash needs a Soul Link, not in this version);
// skill.cpp:8435-8441 (only right after Chain Combo), 2446-2462 (opens Tiger Fist with one sphere, else Chain Crush
// with two, else Asura Strike with four under Fury).
registerSkill(COMBO_FINISH,{
  usableOn:caster=>comboOf(caster)===CHAIN_COMBO,
  delayMs:(caster,_level,listed)=>comboDelay(caster,listed),
  use(ctx){
    const target=comboHit(ctx,240+60*ctx.level)
    const caster=ctx.caster
    if(target===null||caster.hp<=0) return
    if((learned(caster,TIGER_FIST)&&spheres(caster)>=1)||(learned(caster,CHAIN_CRUSH)&&spheres(caster)>=2)
      ||(learned(caster,ASURA)&&spheres(caster)>=4&&hasStatus(caster,'Explosionspirits')))
      startCombo(ctx.step,caster,COMBO_FINISH,ctx.level,comboSkillDelay(ctx))
  }
})

// ref: kitranslation.cpp:12-28: one sphere to a party member holding fewer than five; on failure nothing is spent.
// Builder's call (no map to aim at): the first other living member of the party side that can take one.
registerSkill(1015,{use(ctx){
  const ally=ctx.enc.players.find(fighter=>fighter!==ctx.caster&&fighter.hp>0&&spheres(fighter)<MAX_SPHERES)
  if(ally!==undefined){for(let i=0;i<(ctx.spheresPaid ?? 1);i++)addSphere(ally,ctx.nowMs,durationOf(ctx),MAX_SPHERES);return}
  ctx.caster.sp=Math.min(ctx.caster.maxSp,ctx.caster.sp+skillCost(ctx.skill,ctx.level,ctx.caster).sp)
  // SKILL_NOCONSUME_REQ: the pipeline paid before the handler ran, so the sphere comes back with its own timer.
  restoreSpheres(ctx.caster,ctx.spheresPaid ?? 0,ctx.spheresPaidEndsAtMs ?? [])
}})

// ref: kiexplosion.cpp:13-47: 300% on the target, which is not knocked back; when it lands, every other enemy (plan
// area rule) is knocked back 5 cells and stunned at 70% for the second duration.
registerSkill(1016,{use(ctx){
  const target=ctx.target
  if(target===null) return
  const dealt=weaponHit(ctx,target,{ratioPercent:300})
  endCombo(ctx)
  if(dealt<=0) return
  for(const other of enemiesOf(ctx)){
    if(other===target) continue
    knockBack(ctx.step,other,ctx.skill.knockback[ctx.level-1] ?? 0)
    applyStatus(ctx.step,other,'Stun',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration2[ctx.level-1] ?? 0,ratePer10000:7000})
  }
}})
