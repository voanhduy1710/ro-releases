import {ELEMENTS} from '@ro-idle/game-data'
import {registerSkill} from '../registry.ts'
import {registerPassive} from '../passives.ts'
import {enemiesOf,reportSkillDamage,weaponHit} from '../pipeline.ts'
import {miscAmount} from '../generic.ts'
import {applyStatus} from '../../statuses/engine.ts'
import {rollToHit} from '../../combat/hit.ts'
import {physicalDamage} from '../../combat/physical.ts'
import '../../statuses/jobs/assassin-cross.ts'

/** Assassin Cross skills (reference/src/map/skills/thief/). Create Deadly Poison (ASC_CDP) is left out. */

// ref: battle.cpp:1055-1057: a +(10 + 2 x level)% damage card with a katar; in combat/modifiers.ts.
registerPassive(376,{})

/**
 * ref: thief/enchantdeadlypoison.cpp:13-21: Edp for the first duration (statuses/jobs/assassin-cross.ts) and
 * Watk_Element Poison 25% as long (combat/physical.ts). Needs a Poison Bottle (skill data).
 */
registerSkill(378,{use(ctx){
  const durationMs=ctx.skill.duration1[ctx.level-1] ?? 0
  applyStatus(ctx.step,ctx.caster,'Edp',{source:ctx.caster,level:ctx.level,durationMs,ratePer10000:10000,noRateDef:true,noTickDef:true})
  applyStatus(ctx.step,ctx.caster,'Watk_Element',{source:ctx.caster,level:ctx.level,durationMs,ratePer10000:10000,noRateDef:true,noTickDef:true,
    vals:[ELEMENTS.indexOf('Poison'),25]})
}})

/**
 * Soul Breaker, pre-renewal: a weapon part at 100 x level % (souldestroyer.cpp:20-21) that can miss, plus a misc
 * part of 500 + rnd() % 500 + 5 x level x INT that never misses and ignores the element (battle.cpp:6413-6417),
 * added to the weapon part (battle.cpp:5257-5261) whether or not that part hit.
 */
registerSkill(379,{use(ctx){
  const target=ctx.target
  if(target===null) return
  const hit=rollToHit(ctx.caster,target,ctx.rng,{skill:true})
  const weapon=hit?physicalDamage(ctx.caster,target,{critical:false,skill:{skillId:ctx.skill.id,level:ctx.level,ratioPercent:100*ctx.level,
    hits:ctx.skill.hitCount[ctx.level-1] ?? 1,element:ctx.caster.weapon.element}},ctx.rng,ctx.data):0
  const misc=miscAmount(ctx,target,500+ctx.rng.int(0,499)+5*ctx.level*ctx.caster.stats.int,{ignoreFlee:true,ignoreElement:true})
  reportSkillDamage(ctx,target,hit||misc>0,weapon+misc,'weapon')
}})

/**
 * Meteor Assault, pre-renewal: 40 + 40 x level % on every enemy around (meteorassault.cpp:15-16); each one hit
 * rolls one of Blind, Stun or Bleeding at (5 + 5 x level)%, for the second duration of level 1, 2 or 3
 * (meteorassault.cpp:25-37).
 */
const AILMENTS=['Blind','Stun','Bleeding'] as const
registerSkill(406,{use(ctx){
  for(const target of enemiesOf(ctx)){
    const outcome={hit:false}
    const dealt=weaponHit(ctx,target,{ratioPercent:40+40*ctx.level,outcome})
    if(!outcome.hit||dealt<=0||target.hp<=0) continue
    const pick=ctx.rng.int(0,2)
    applyStatus(ctx.step,target,AILMENTS[pick]!,{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration2[pick] ?? 0,ratePer10000:(5+5*ctx.level)*100})
  }
}})
