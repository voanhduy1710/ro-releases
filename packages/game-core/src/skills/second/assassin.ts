import {registerSkill} from '../registry.ts'
import {registerPassive} from '../passives.ts'
import {ratioSkill,firstUnitPassAt} from '../generic.ts'
import {skillLevel} from '../level.ts'
import {enemiesOf,weaponHit} from '../pipeline.ts'
import {placeZone,registerZone,type ZoneContext} from '../zones.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {endStatuses} from '../../fight/status-changes.ts'
import type {Combatant} from '../../state/types.ts'
import type {SkillContext} from '../registry.ts'
import '../../statuses/jobs/assassin.ts'

// ref: battle.cpp:5043-5065; the hand percentages are applied in combat/physical.ts (step 10).
registerPassive(132,{})
registerPassive(133,{})
// ref: battle.cpp:2393-2396: +3 per level with a katar, at the mastery step.
registerPassive(134,{mastery(level,_self,_target,type){return type==='Katar'?3*level:0}})
// ref: thief/sonicblow.cpp:25-26,42-46; read by Sonic Blow below.
registerPassive(1003,{})

/** Toggle a stealth status that lasts until its SP upkeep fails (status.cpp:11258-11276: duration is the drain interval). */
export function toggleStealth(ctx:SkillContext,name:string):void {
  if(hasStatus(ctx.caster,name)){endStatuses(ctx.step,ctx.caster,[name]);return}
  applyStatus(ctx.step,ctx.caster,name,{source:ctx.caster,level:ctx.level,durationMs:Number.MAX_SAFE_INTEGER-ctx.nowMs,ratePer10000:10000})
}
// ref: thief/cloaking.cpp:13-33; upkeep in statuses/stealth.ts; skills and attacks end it (pipeline.ts, fight/step.ts).
registerSkill(135,{use(ctx){toggleStealth(ctx,'Cloaking')}})

// ref: thief/sonicblow.cpp:24-26 (200 + 50 x level, +10% of the ratio with Sonic Acceleration), :42-46 (hit +50%),
// :36 (Stun (2 x level + 10)% for the second duration).
registerSkill(136,{use(ctx){
  const target=ctx.target
  if(target===null) return
  const accel=(ctx.caster.skills?.[1003] ?? 0)>0&&ctx.caster.kind==='player'
  let ratioPercent=100+200+50*ctx.level
  if(accel) ratioPercent+=Math.trunc(ratioPercent/10)
  const outcome={hit:false}
  weaponHit(ctx,target,{ratioPercent,...(accel?{hitPercent:50}:{}),outcome})
  if(outcome.hit&&target.hp>0)applyStatus(ctx.step,target,'Stun',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration2[ctx.level-1] ?? 0,ratePer10000:(2*ctx.level+10)*100})
}})

// ref: thief/grimtooth.cpp:12-28: 100 + 20 x level on every enemy (area rule), Quagmire level 0 on monsters that are
// not status immune for the second duration. Needs Hiding and a katar (skill data).
ratioSkill(137,{ratio:level=>100+20*level,after(ctx,target,dealt){
  const mob=target.mobId===null?undefined:ctx.data.mob(target.mobId)
  if(dealt>0&&target.hp>0&&mob!==undefined&&!mob.immunities.statusEffects)
    applyStatus(ctx.step,target,'Quagmire',{source:ctx.caster,level:0,durationMs:ctx.skill.duration2[ctx.level-1] ?? 0,ratePer10000:10000})
}})

// ref: thief/enchantpoison.cpp:13-26; statuses/jobs/assassin.ts.
registerSkill(138,{use(ctx){
  const target=ctx.target ?? ctx.caster
  applyStatus(ctx.step,target,'EncPoison',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration1[ctx.level-1] ?? 0,ratePer10000:10000})
}})

// ref: skill_factory_thief.cpp:151 (status skill); statuses/jobs/assassin.ts.
registerSkill(139,{use(ctx){
  applyStatus(ctx.step,ctx.caster,'PoisonReact',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration1[ctx.level-1] ?? 0,ratePer10000:10000})
}})

// ref: skill.cpp:7054-7057: each enemy on the dust without Poison is poisoned (resistance applies) for the second
// duration; every enemy stands on it (plan area rule), and newcomers enter it.
function dust(ctx:ZoneContext,target:Combatant):void {
  if(target.hp>0&&!hasStatus(target,'Poison'))
    applyStatus(ctx.step,target,'Poison',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration2[ctx.level-1] ?? 0,ratePer10000:10000})
}
registerZone(140,{onEnter:dust,tick(ctx){for(const target of enemiesOf(ctx))dust(ctx,target)}})
registerSkill(140,{use(ctx){
  const interval=ctx.skill.unit?.intervalMs ?? 1000,duration=skillLevel(ctx.skill.duration1,ctx.level) ?? 0
  placeZone(ctx.step,{skillId:140,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(ctx.caster)?'monsters':'party',covers:'all',targetId:null,row:null,
    endsAtMs:ctx.nowMs+duration,tickMs:interval,nextTickAtMs:firstUnitPassAt(ctx.nowMs,duration),hitsLeft:null})
}})

// ref: thief/venomsplasher.cpp:27-45: only on a target at 3/4 HP or less that is not status immune; the countdown
// lasts the first duration plus the 2 x 500 ms of its own timer (status.cpp:14528-14538). Blast in statuses/jobs/assassin.ts.
registerSkill(141,{
  usableOn:(_caster,target)=>target.hp<=Math.trunc(target.maxHp*3/4),
  use(ctx){
    const target=ctx.target
    const mob=target?.mobId==null?undefined:ctx.data.mob(target.mobId)
    if(target===null||mob?.immunities.statusEffects===true||target.hp>Math.trunc(target.maxHp*3/4)) return
    applyStatus(ctx.step,target,'Splasher',{source:ctx.caster,level:ctx.level,durationMs:(ctx.skill.duration1[ctx.level-1] ?? 0)+500,ratePer10000:10000})
  }
})

// ref: thief/throwvenomknife.cpp:13-21: 100% (pre-renewal), thrown ammunition (skill.cpp:8345), Poison 100%.
registerSkill(1004,{use(ctx){
  const target=ctx.target
  if(target===null) return
  const outcome={hit:false}
  weaponHit(ctx,target,{ratioPercent:100,usesAmmo:true,outcome})
  if(outcome.hit&&target.hp>0)applyStatus(ctx.step,target,'Poison',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration2[ctx.level-1] ?? 0,ratePer10000:10000})
}})
