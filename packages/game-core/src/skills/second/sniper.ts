import type {Element} from '@ro-idle/game-data'
import {registerSkill,type SkillContext} from '../registry.ts'
import {statusSkill,miscDamage} from '../generic.ts'
import {enemiesOf,reportSkillDamage} from '../pipeline.ts'
import {physicalDamage} from '../../combat/physical.ts'
import {criticalChance} from '../../combat/critical.ts'
import {rollToHit} from '../../combat/hit.ts'
import type {Combatant} from '../../state/types.ts'
import {blitzBase} from './hunter.ts'
import '../../statuses/jobs/sniper.ts'

// ref: skill_factory_archer.cpp SN_SIGHT StatusSkillImpl (on oneself); status.cpp:11630-11632.
statusSkill(380)
// ref: windwalker.cpp:14-23 (the caster's party, whole map: splash -1); status.cpp:11347-11348.
statusSkill(383,{on:'party'})

// ref: falconassault.cpp:9-11; battle.cpp:6374-6394 (pre-renewal): Blitz Beat's hit, × Blitz Beat 5's hit count
// (DAMAGE_DIV_FIX2), × (150 + 70 × level) / 100.
registerSkill(381,{use(ctx){
  if(ctx.target===null) return
  const hits=ctx.data.skill(129)?.hitCount[4] ?? 5
  let damage=blitzBase(ctx.caster)
  if(hits>1) damage*=hits
  miscDamage(ctx,ctx.target,Math.trunc(damage*(150+70*ctx.level)/100))
}})

function elementOf(ctx:SkillContext):Element {
  const listed=ctx.skill.element[ctx.level-1]
  return listed===undefined||listed==='Weapon'||listed==='Endowed'||listed==='Random'?ctx.caster.weapon.element:listed
}
// ref: focusedarrowstrike.cpp:13-26 (pre-renewal 100 + 50 × level on top of 100; a monster's splash hits use
// -100 + 140 × level, and every pre-renewal hit carries the splash flag, 37-38). Plan area rule: every monster.
// battle.cpp:3080-3086 (critical +200), 3047 (no ammunition critical for skills), 4173 (the critical keeps the
// normal damage roll but still bypasses DEF and the hit roll).
function sharpShot(ctx:SkillContext,target:Combatant):void {
  const ratioPercent=ctx.caster.kind==='monster'?140*ctx.level:200+50*ctx.level
  const critical=ctx.caster.critical>0&&ctx.rng.int(0,999)<criticalChance(ctx.caster,target,{bonus:200})
  const hit=critical||rollToHit(ctx.caster,target,ctx.rng,{skill:true})
  const damage=hit?physicalDamage(ctx.caster,target,{critical,skill:{skillId:ctx.skill.id,level:ctx.level,ratioPercent,hits:ctx.skill.hitCount[ctx.level-1] ?? 1,element:elementOf(ctx),plainCriticalRoll:true}},ctx.rng,ctx.data):0
  reportSkillDamage(ctx,target,hit,damage)
}
registerSkill(382,{use(ctx){for(const target of enemiesOf(ctx)) sharpShot(ctx,target)}})
