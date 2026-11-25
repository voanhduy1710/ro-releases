import { modifierExactly } from '../equipment/bonus-set.ts'
import { isOnPlayerSide } from '../fight/targeting.ts'
import type { Combatant } from '../state/types.ts'
import { SKILL } from './ids.ts'
import { enemiesOf, giveStatus, healFighter, magicHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'
import {endStatuses} from '../fight/status-changes.ts'
import type { SkillContext, SkillHandler } from './registry.ts'
import { statusSkill } from './generic.ts'
import { placeZone } from './zones.ts'
import { rowOf } from './area.ts'
import { applyStatus } from '../statuses/engine.ts'
import { statusEntry } from '../statuses/registry.ts'
import '../statuses/jobs/acolyte.ts'

/** Acolyte skills (reference/src/map/skills/acolyte/). */

/** Divine Protection (`rollDefense`, combat/defense.ts) and Demon Bane (`masteryDamage`, combat/physical.ts). */
registerPassive(SKILL.AL_DP)
registerPassive(SKILL.AL_DEMONBANE)

/** `max_heal_lv` and `max_heal` (conf/battle/skill.conf:248-249): from this level on Heal gives a fixed amount. */
const MAX_HEAL_LEVEL = 11
const MAX_HEAL = 9999

/**
 * What a Heal is worth (`skill_calc_heal`, reference/src/map/skill.cpp:518-652, Pre-Renewal):
 * `(base level + INT) / 8 × (4 + 8 × level)`, the division cut off first; used as an attack it is worth half
 * (603); then the gear bonus of the caster for the skill and of the target for being healed by it.
 */
export const HP_MEDITATIO = 363
/** Brain Surgery (`HLIF_BRAIN`, skills.json). */
const HLIF_BRAIN_ID = 8003
export function healAmount(ctx: SkillContext, target: Combatant, asAttack: boolean): number {
  if (ctx.level >= MAX_HEAL_LEVEL) return MAX_HEAL
  let hp = Math.trunc((ctx.caster.level + ctx.caster.stats.int) / 8) * (4 + 8 * ctx.level)
  // ref: skill.cpp:586-596 (non-RENEWAL): Meditatio adds 2% per level before the halving.
  const meditatio = ctx.caster.kind === 'player' ? (ctx.caster.skills?.[HP_MEDITATIO] ?? 0) : 0
  // ref: skill.cpp:596-601: else a homunculus's Brain Surgery, 2% per level.
  const brain = ctx.caster.kind === 'homunculus' ? (ctx.caster.skills?.[HLIF_BRAIN_ID] ?? 0) : 0
  if (meditatio > 0) hp += Math.trunc((hp * meditatio * 2) / 100)
  else if (brain > 0) hp += Math.trunc((hp * brain * 2) / 100)
  if (asAttack) hp = Math.trunc(hp / 2)
  if (ctx.caster.kind === 'player') {
    hp += Math.trunc((hp * modifierExactly(ctx.caster.bonuses, 'skillHealPercent', ctx.skill.id)) / 100)
  }
  if (target.kind === 'player') {
    hp += Math.trunc((hp * modifierExactly(target.bonuses, 'skillHealReceivedPercent', ctx.skill.id)) / 100)
  }
  // ref: skill.cpp:747-764 (pre-renewal): Critical Wounds (NPC_CRITICALWOUND) takes its percentage off a heal.
  const wound = asAttack ? 0 : (statusEntry(target.statuses, 'Criticalwound')?.[1].vals?.[0] ?? 0)
  if (wound > 0) hp -= Math.trunc((hp * wound) / 100)
  return hp
}

/**
 * Heal: on the side of the user it gives HP back. Aimed at an enemy it only works on the Undead element, which
 * takes half the heal as Holy magic that ignores magic defence (heal.cpp:13-64; battle.cpp:5891-5896).
 */
registerSkill(SKILL.AL_HEAL, {
  usableOn(caster, target) {
    return target.kind === caster.kind || target.element === 'Undead'
  },
  use(ctx) {
    const target = ctx.target
    if (target === null) return
    if (isOnPlayerSide(ctx.enc, target) === isOnPlayerSide(ctx.enc, ctx.caster)) healFighter(ctx, target, healAmount(ctx, target, false))
    else magicHit(ctx, target, { ratioPercent: 100, fixedDamage: healAmount(ctx, target, true) })
  }
})

/** The three buffs: the status of the skill, at its level, for its duration (statuses/buffs.ts). */
const buff: SkillHandler = {
  use(ctx) {
    if (ctx.target !== null) giveStatus(ctx, ctx.target)
  }
}
/**
 * Increase AGI also costs 15 HP, which the data says (incagi.cpp:12-29). Blessing and Increase AGI go on the one
 * they are aimed at, the user or an ally (stage 4 Task 2).
 */
registerSkill(SKILL.AL_INCAGI, buff)
registerSkill(SKILL.AL_BLESSING, buff)
/**
 * Angelus is cast on oneself and, for a character in a party, gives its status to every member on the same map
 * (angelus.cpp:18-32, `party_foreachsamemap`): here every living player fighter. Anyone else gets it alone.
 */
registerSkill(SKILL.AL_ANGELUS, {
  use(ctx) {
    const allies = ctx.caster.kind === 'player' ? ctx.enc.players : [ctx.caster]
    for (const ally of allies) if (ally === ctx.caster || ally.hp > 0) giveStatus(ctx, ally)
  }
})

/**
 * Holy Light: 125% Holy magic (holylight.cpp:18-21). It is a quest skill, so skill points cannot buy it; until
 * quests exist no character has it.
 */
registerSkill(SKILL.AL_HOLYLIGHT, {
  use(ctx) {
    if (ctx.target !== null) magicHit(ctx, ctx.target, { ratioPercent: 125 })
  }
})
// ref: acolyte/cure.cpp:16-27; Crusader inherits this first-job skill too.
registerSkill(35,{use(ctx){
  if(ctx.target===null || (ctx.target.mobId!==null&&ctx.data.mob(ctx.target.mobId)?.immunities.statusEffects===true))return
  endStatuses(ctx.step,ctx.target,['Silence','Blind','Confusion','Bitescar'])
}})

// ref: acolyte/ruwach.cpp:13-16; the detection and its 145% hit are the Ruwach status (statuses/jobs/acolyte.ts).
statusSkill(24)
// ref: acolyte/pneuma.cpp:9-14; skill.cpp:7719. Plan: a 3 x 3 ally cell is the row of the member it is cast on;
// zones.ts keeps it off a Safety Wall (skill.cpp:6103) and blocks ranged non-magic hits (battle.cpp:1475).
registerSkill(25,{use(ctx){
  const target=ctx.target ?? ctx.caster
  placeZone(ctx.step,{skillId:25,level:ctx.level,ownerId:ctx.caster.id,side:ctx.enc.players.includes(target)?'party':'monsters',covers:'row',targetId:null,row:rowOf(target),
    endsAtMs:ctx.nowMs+(ctx.skill.duration1[ctx.level-1] ?? 0),tickMs:null,nextTickAtMs:null,hitsLeft:null})
}})
// ref: acolyte/decagi.cpp:17-22: (50 + 3 x level + (base level + INT) / 5)% before the target's resistance.
registerSkill(30,{use(ctx){
  if(ctx.target===null)return
  const rate=50+3*ctx.level+Math.trunc((ctx.caster.level+ctx.caster.stats.int)/5)
  applyStatus(ctx.step,ctx.target,'DecreaseAgi',{source:ctx.caster,level:ctx.level,durationMs:ctx.skill.duration1[ctx.level-1] ?? 0,ratePer10000:rate*100})
}})
// ref: acolyte/crucis.cpp:14-24 ((25 + 4 x level + caster level - target level)% on every enemy in the area);
// status.cpp:10327-10330 (Undead element or Demon race, never a player), 10877-10880 (no time limit).
registerSkill(32,{use(ctx){
  for(const target of enemiesOf(ctx)){
    if(target.kind==='player'||(target.element!=='Undead'&&target.race!=='Demon'))continue
    applyStatus(ctx.step,target,'SignumCrucis',{source:ctx.caster,level:ctx.level,durationMs:Number.MAX_SAFE_INTEGER-ctx.nowMs,ratePer10000:(25+4*ctx.level+ctx.caster.level-target.level)*100})
  }
}})
