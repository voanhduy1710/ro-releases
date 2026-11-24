import type {Combatant} from '../../state/types.ts'
import {registerSkill,type SkillContext} from '../registry.ts'
import {ratioSkill} from '../generic.ts'
import {healFighter,skillCost} from '../pipeline.ts'
import {applyStatus,hasStatus} from '../../statuses/engine.ts'
import {statusEntry} from '../../statuses/registry.ts'
import {startStatus,endStatuses} from '../../fight/status-changes.ts'
import {fixedHit} from '../../fight/damage.ts'
import {MARIONETTE_STATS} from '../../statuses/jobs/clown.ts'

// Clown (Minstrel) and Gypsy: both jobs share every CG_ skill. CG_MOONLIT and CG_HERMODE are on the skip list.

// ref: archer/vulcanarrow.cpp:13-19 (pre-Renewal 100 + 100 + 100 x level). Instrument or whip and an arrow come
// from the skill data; the -9 hit count is the pipeline's.
ratioSkill(394,{ratio:level=>200+100*level})

const PERFORMERS=new Set(['Bard','Dancer','Clown','Gypsy'])
const MAX_PARAMETER=99 // conf/battle/player.conf max_parameter, pre-Renewal default
function refundSp(ctx:SkillContext):void {ctx.caster.sp=Math.min(ctx.caster.maxSp,ctx.caster.sp+skillCost(ctx.skill,ctx.level,ctx.caster).sp)}

// ref: archer/marionettecontrol.cpp:13-48; status.cpp:11377-11414. Lends half the caster's own stat points to a
// party member, until it is cast again on the same target or either of them dies (the reference ends it out of
// 7 cells, which a fight without a map never is). Not on a performer of the caster's own sex, nor on a target
// under Curse or Quagmire; a failure costs nothing.
registerSkill(396,{use(ctx){
  const {caster,target}=ctx
  if(target===null||target===caster) return
  const gender=(fighter:Combatant)=>ctx.step.world?.character(fighter.id)?.gender
  const mine=statusEntry(caster.statuses,'Marionette')?.[1],theirs=statusEntry(target.statuses,'Marionette2')?.[1]
  const fail=()=>refundSp(ctx)
  if((caster.kind==='player'&&target.kind==='player'&&PERFORMERS.has(target.job ?? '')&&gender(target)===gender(caster))||
    hasStatus(target,'Curse')||hasStatus(target,'Quagmire')) return fail()
  if(mine===undefined&&theirs===undefined){
    const own=ctx.step.world?.character(caster.id)?.stats ?? caster.stats
    const half=MARIONETTE_STATS.map(key=>Math.min(Math.trunc(own[key]/2),0xFF))
    const lent=MARIONETTE_STATS.map((key,i)=>Math.max(0,Math.min(half[i]!,MAX_PARAMETER-target.stats[key],0xFF)))
    const endsAtMs=Number.MAX_SAFE_INTEGER
    startStatus(ctx.step,caster,'Marionette',{level:ctx.level,endsAtMs,sourceId:target.id,vals:half})
    startStatus(ctx.step,target,'Marionette2',{level:ctx.level,endsAtMs,sourceId:caster.id,vals:lent})
  }else if(mine?.sourceId===target.id&&theirs?.sourceId===caster.id){
    endStatuses(ctx.step,caster,['Marionette'])
    endStatuses(ctx.step,target,['Marionette2'])
  }else fail()
},usableOn:(caster,target)=>target!==caster&&target.kind===caster.kind})

// ref: archer/longingforfreedom.cpp:14-26; status.cpp:11076-11077. Only during an ensemble (Dancing with a
// partner) that is not Moonlight Petals, and not while already under it.
registerSkill(487,{use(ctx){
  const {caster}=ctx,dancing=statusEntry(caster.statuses,'Dancing')?.[1]
  if(hasStatus(caster,'Longing')||dancing===undefined||dancing.sourceId==null||dancing.sourceId===caster.id) return
  if(dancing.vals?.[0]===ctx.data.skillByName('CG_MOONLIT')?.id) return
  startStatus(ctx.step,caster,'Longing',{level:ctx.level,endsAtMs:ctx.nowMs+(ctx.skill.duration1[ctx.level-1] ?? 0),sourceId:caster.id,vals:[500-100*ctx.level]})
}})

/**
 * Tarot Card of Fate. ref: archer/tarotcardoffate.cpp:23-46 (works when rnd()%100 <= 8 x level; SP is paid only
 * then; never on a target under Basilica), 57-185 (official card chances, tarotcard_equal_chance: no).
 */
function status(ctx:SkillContext,target:Combatant,name:string,level:number,durationMs:number,ratePer10000=10000,vals?:number[]):void {
  applyStatus(ctx.step,target,name,{source:ctx.caster,level,durationMs,ratePer10000,...(vals===undefined?{}:{vals})})
}
/** skill_get_time / time2 of the skill a status is looked up by (status_db.getSkill), at level 1. */
function lookup(ctx:SkillContext,skill:string,which:'duration1'|'duration2'):number {return ctx.data.skillByName(skill)?.[which][0] ?? 0}
/** The card drawn from rnd()%100: 1 The Fool ... 14 The Sun. */
export function tarotCard(roll:number):number {
  const bounds=[10,20,30,37,47,62,63,69,74,82,83,85,90]
  const index=bounds.findIndex(bound=>roll<bound)
  return index<0?14:index+1
}
function drawTarot(ctx:SkillContext,target:Combatant):void {
  const card=tarotCard(ctx.rng.int(0,99)),time=ctx.skill.duration2[ctx.level-1] ?? 0
  switch(card){
    case 1:target.sp=0;break // The Fool: SP to 0
    case 2:status(ctx,target,'Incmatkrate',-50,time);break // The Magician
    case 3:endStatuses(ctx.step,target,Object.keys(target.statuses).filter(name=>{ // The High Priestess
      const flags=ctx.data.status(name)?.flags ?? []
      return !flags.includes('NoClearbuff')&&(flags.includes('RemoveChemicalProtect')||!flags.includes('Debuff'))
    }));break
    // The Chariot: 1000 damage. Its armor break does nothing to monsters (battle.conf break_mob_equip: no), and
    // players' gear does not break in this game.
    case 4:fixedHit(ctx.step,ctx.caster,target,1000,ctx.skill.id);break
    case 5:status(ctx,target,'Incatkrate',-50,time);break // Strength
    // The Lovers: heals 2000 HP. The teleport has no place in a fight without a map.
    case 6:healFighter(ctx,target,2000);break
    case 7:drawTarot(ctx,target);drawTarot(ctx,target);break // Wheel of Fortune
    case 8:{ // The Hanged Man
      const pick=ctx.rng.int(0,2)
      if(pick===0) status(ctx,target,'Ankle',ctx.level,time)
      else if(pick===1) status(ctx,target,'Freeze',ctx.level,lookup(ctx,'NPC_WIDEFREEZE','duration2'))
      else {
        const wait=lookup(ctx,'NPC_PETRIFYATTACK','duration1'),total=lookup(ctx,'NPC_PETRIFYATTACK','duration2')
        status(ctx,target,'StoneWait',ctx.level,wait,10000,[Math.max(1,total-wait)])
      }
      break
    }
    case 9:{ // Death: Coma (HP and SP to 1, status.cpp:11483-11485), Curse and Poison
      const mob=target.mobId===null?undefined:ctx.data.mob(target.mobId),coma=ctx.data.status('Coma')
      const immune=(mob?.immunities.statusEffects===true&&coma?.flags.includes('BossResist'))||(mob?.isMvp===true&&coma?.flags.includes('MvpResist'))
      if(!immune&&target.hp>0){target.hp=Math.min(target.hp,1);target.sp=Math.min(target.sp,1)}
      status(ctx,target,'Curse',ctx.level,lookup(ctx,'NPC_CURSEATTACK','duration2'))
      status(ctx,target,'Poison',ctx.level,lookup(ctx,'NPC_POISON','duration2'))
      break
    }
    // Temperance: Confusion. It is started (statuses/ailments.ts), but its random walking has no effect without a map.
    case 10:status(ctx,target,'Confusion',ctx.level,time);break
    case 11: // The Devil; its Curse chance is the level in percent (sc_start rate argument skill_lv).
      fixedHit(ctx.step,ctx.caster,target,6666,ctx.skill.id)
      status(ctx,target,'Incatkrate',-50,time)
      status(ctx,target,'Incmatkrate',-50,time)
      status(ctx,target,'Curse',100,lookup(ctx,'NPC_CURSEATTACK','duration2'),ctx.level*100)
      break
    case 12:fixedHit(ctx.step,ctx.caster,target,4444,ctx.skill.id);break // The Tower
    case 13:status(ctx,target,'Stun',ctx.level,lookup(ctx,'NPC_STUNATTACK','duration2'));break // The Star
    default: // The Sun
      for(const name of ['Incatkrate','Incmatkrate','Inchitrate','Incfleerate','Incdefrate']) status(ctx,target,name,-20,time)
  }
}
registerSkill(489,{use(ctx){
  const target=ctx.target
  if(target===null||target.hp<=0) return
  if(ctx.rng.int(0,99)>ctx.level*8||hasStatus(target,'Basilica')){refundSp(ctx);return}
  drawTarot(ctx,target)
}})
