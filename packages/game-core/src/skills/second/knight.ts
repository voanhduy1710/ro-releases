import {skillLevel} from '../level.ts'
import {registerSkill} from '../registry.ts'
import {registerPassive} from '../passives.ts'
import {ratioSkill,statusSkill} from '../generic.ts'
import {enemiesOf,weaponHit} from '../pipeline.ts'
import {knockBack} from '../zones.ts'
import {tuning} from '../../tuning.ts'
import '../../statuses/jobs/knight.ts'

// ref: battle.cpp:2348-2358, after defense; the plan supplies a free Peco once Riding is learned.
registerPassive(55,{mastery(level,self,_target,type){return type==='1hSpear'||type==='2hSpear'?level*((self.skills?.[63] ?? 0)>0?5:4):0}})
// ref: status.cpp:3679-3681,4632-4633; effects implemented in derive/passives.ts.
registerPassive(63,{})
registerPassive(64,{})

// ref: swordman/pierce.cpp:11-16,20,27-28. Hit count is target size + 1.
registerSkill(56,{use(ctx){
  if(ctx.target===null) return
  const hits=ctx.target.size==='Small'?1:ctx.target.size==='Medium'?2:3
  const single={...ctx,skill:{...ctx.skill,hitCount:ctx.skill.hitCount.map(()=>hits)}}
  weaponHit(single,ctx.target,{ratioPercent:100+10*ctx.level,hitPercent:5*ctx.level})
}})
// ref: swordman/brandishspear.cpp:63-73; plan uses inner area for every enemy.
ratioSkill(57,{ratio(level){const base=100+20*level;return base+(level>3?Math.trunc(base/2):0)+(level>6?Math.trunc(base/4):0)+(level>9?Math.trunc(base/8):0)}})
// ref: swordman/spearstab.cpp:17-40,45; line splash maps to every enemy by the area rule.
registerSkill(58,{use(ctx){for(const target of enemiesOf(ctx)) if(weaponHit(ctx,target,{ratioPercent:100+20*ctx.level})>0)knockBack(ctx.step,target,skillLevel(ctx.skill.knockback,ctx.level) ?? 0)}})
// ref: swordman/spearboomerang.cpp:10.
ratioSkill(59,{ratio:level=>100+50*level})
// ref: status.cpp:11050-11054; status handler implements the ASPD effect.
statusSkill(60)
// ref: swordman/counterattack.cpp:16-19; retaliation is before normal hit/damage rolls.
statusSkill(61)
// ref: swordman/bowlingbash.cpp:33,127-136; abstract collision threshold is a plan default.
registerSkill(62,{use(ctx){
  const enemies=enemiesOf(ctx),hits=enemies.length>=tuning.bowlingBashDoubleHitAt?2:1
  for(const target of enemies) for(let hit=0;hit<hits&&target.hp>0;hit++) weaponHit(ctx,target,{ratioPercent:100+40*ctx.level})
}})
// ref: swordman/chargeattack.cpp:46-55; opening and later distances are plan defaults (tuning.ts).
registerSkill(1001,{use(ctx){
  if(ctx.target===null) return
  const cells=ctx.caster.attackReadyAtMs===undefined?tuning.chargeAttackOpeningCells:tuning.chargeAttackLaterCells
  const ratioPercent=100+100*Math.max(0,Math.min(4,Math.trunc((cells-1)/3)))
  if(weaponHit(ctx,ctx.target,{ratioPercent})>0) knockBack(ctx.step,ctx.target,cells)
}})
