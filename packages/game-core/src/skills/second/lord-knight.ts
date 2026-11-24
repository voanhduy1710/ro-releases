import {skillLevel} from '../level.ts'
import {registerSkill} from '../registry.ts'
import {ratioSkill,statusSkill} from '../generic.ts'
import {weaponHit} from '../pipeline.ts'
import {applyStatus} from '../../statuses/engine.ts'
import {statusEntry} from '../../statuses/registry.ts'
import '../../statuses/jobs/lord-knight.ts'

// ref: swordman/skill_factory_swordman.cpp: LK_AURABLADE/LK_PARRYING/LK_CONCENTRATION/LK_BERSERK StatusSkillImpl cases.
for(const id of [355,356,357,359])statusSkill(id)
// ref: swordman/relax.cpp:14-20; plan translates sitting regeneration into the rest rate.
statusSkill(358)
// ref: battle.cpp:4027-4055,3393-3418; swordman/spiralpierce.cpp:35-40. Player formula ignores DEF.
registerSkill(397,{use(ctx){
  if(ctx.target===null) return
  // Fighter keeps no inventory IO; the world supplies the equipped item metadata through the pure accessor.
  const weight=ctx.step.world?.weaponWeight?.(ctx.caster.id) ?? 0
  let base=Math.trunc(weight*8/100)
  base+=Math.trunc(base*50*ctx.level/100)
  if(ctx.caster.kind!=='player'){
    const min=Math.min(ctx.caster.atkMin,ctx.caster.atkMax)
    base=min+(ctx.caster.atkMax>min?ctx.rng.int(0,ctx.caster.atkMax-min-1):0)+ctx.caster.baseAtk
  }
  base+=Math.trunc(ctx.caster.stats.str/10)**2
  base=Math.trunc(base*(ctx.target.size==='Small'?125:ctx.target.size==='Large'?75:100)/100)
  const used=ctx.caster.kind==='player'?ctx:{...ctx,skill:{...ctx.skill,element:ctx.skill.element.map(()=>'Neutral' as const)}}
  // spiralpierce.cpp:18-19: a monster's hit is BF_LONG|BF_MISC, so weapon-only protections (Auto Guard, Defender) miss it.
  if(weaponHit(used,ctx.target,{ratioPercent:100,fixedDamage:base,...(ctx.caster.kind==='player'?{}:{kind:'misc' as const})})>0)applyStatus(ctx.step,ctx.target,'Ankle',{source:ctx.caster,level:0,durationMs:skillLevel(ctx.skill.duration2,ctx.level) ?? 1000,ratePer10000:10000})
}})
// ref: swordman/traumaticblow.cpp:14,22-25,35-37; Demon and Undead targets do not bleed.
ratioSkill(398,{usableOn:(_caster,target)=>target.monsterClass!=='Boss',ratio:level=>100+40*level,inflict:{status:'Bleeding',ratePer10000:(_level,ctx)=>ctx.target?.element==='Undead'||ctx.target?.race==='Demon'?0:5000}})
// ref: swordman/vitalstrike.cpp:14-18,26-32; break flags stack except an already broken neck. The broken neck doubles
// the base ratio after Berserk's +100 and Overthrust are in it (battle.cpp:4415-4433).
registerSkill(399,{use(ctx){
  const target=ctx.target
  if(target===null) return
  const old=statusEntry(target.statuses,'JointBeat')?.[1].vals?.[0] ?? 0
  let bit=1<<ctx.rng.int(0,5)
  if(old&32)bit=32
  if(weaponHit(ctx,target,{ratioPercent:50+10*ctx.level,...(bit===32?{extra:{ratioTimes:2}}:{})})<=0 || old&32) return
  applyStatus(ctx.step,target,'JointBeat',{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration2,ctx.level) ?? 0,
    ratePer10000:(50*(ctx.level+1)-Math.trunc(270*target.stats.str/100))*10,vals:[old|bit,bit&~old]})
}})
