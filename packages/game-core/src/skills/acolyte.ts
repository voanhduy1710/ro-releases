import { modifierExactly } from '../equipment/bonus-set.ts'
import { isOnPlayerSide } from '../fight/targeting.ts'
import type { Combatant } from '../state/types.ts'
import { SKILL } from './ids.ts'
import { giveStatus, healFighter, magicHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'
import {endStatuses} from '../fight/status-changes.ts'
import type { SkillContext, SkillHandler } from './registry.ts'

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
function healAmount(ctx: SkillContext, target: Combatant, asAttack: boolean): number {
  if (ctx.level >= MAX_HEAL_LEVEL) return MAX_HEAL
  let hp = Math.trunc((ctx.caster.level + ctx.caster.stats.int) / 8) * (4 + 8 * ctx.level)
  if (asAttack) hp = Math.trunc(hp / 2)
  if (ctx.caster.kind === 'player') {
    hp += Math.trunc((hp * modifierExactly(ctx.caster.bonuses, 'skillHealPercent', ctx.skill.id)) / 100)
  }
  if (target.kind === 'player') {
    hp += Math.trunc((hp * modifierExactly(target.bonuses, 'skillHealReceivedPercent', ctx.skill.id)) / 100)
  }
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
/** Increase AGI also costs 15 HP, which the data says (incagi.cpp:12-29). */
registerSkill(SKILL.AL_INCAGI, buff)
registerSkill(SKILL.AL_BLESSING, buff)
registerSkill(SKILL.AL_ANGELUS, buff)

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
