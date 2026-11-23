import {registerSkill} from '../registry.ts'
import {applyStatus} from '../../statuses/engine.ts'
import {toggleStealth} from './assassin.ts'
import {stripEquipment} from './rogue.ts'
import '../../statuses/jobs/stalker.ts'

/** Stalker skills (reference/src/map/skills/thief/). */

// ref: thief/stealth.cpp:12-24: a toggle; upkeep and the Strength boost live in statuses/stealth.ts, and nothing but
// Chase Walk may be used under it (skills/pipeline.ts).
registerSkill(389,{use(ctx){toggleStealth(ctx,'Chasewalk')}})

/**
 * ref: thief/counterinstinct.cpp (a status skill): Rejectsword until three reflections are used up
 * (statuses/jobs/stalker.ts). Its Auto Counter additional effect only follows a damaging skill, which this is not.
 */
registerSkill(390,{use(ctx){
  applyStatus(ctx.step,ctx.caster,'Rejectsword',{source:ctx.caster,level:ctx.level,durationMs:Number.MAX_SAFE_INTEGER-ctx.nowMs,ratePer10000:10000,noRateDef:true,noTickDef:true})
}})

// ref: skill_factory_thief.cpp (status skill): Preserve for the first duration.
registerSkill(475,{use(ctx){
  applyStatus(ctx.step,ctx.caster,'Preserve',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration1[ctx.level-1] ?? 0,ratePer10000:10000,noRateDef:true,noTickDef:true})
}})

// ref: thief/divestall.cpp:12-27; skill.cpp:2104-2110: every part at once, at least 50 + 20 x level of 1000.
registerSkill(476,{use(ctx){if(ctx.target!==null)stripEquipment(ctx,ctx.target,['weapon','shield','armor','helm'],true)}})
