import { forceTarget } from '../fight/monster-target.ts'
import { isOnPlayerSide } from '../fight/targeting.ts'
import {skillLevel} from './level.ts'
import { ENDURE_HITS, STATUS } from '../statuses/buffs.ts'
import { SKILL } from './ids.ts'
import { enemiesOf, giveStatus, weaponHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'
import {applyStatus,hasStatus} from '../statuses/engine.ts'
import {endStatuses} from '../fight/status-changes.ts'
import '../statuses/jobs/swordman.ts'

/** Swordman skills (reference/src/map/skills/swordman/). */

/** Sword Mastery and Two-Handed Sword Mastery: + 4 damage per level (`masteryDamage`, combat/physical.ts). */
registerPassive(SKILL.SM_SWORD)
registerPassive(SKILL.SM_TWOHAND)
/** Increase HP Recovery: faster HP regeneration while sitting (rules/rest.ts) and more from potions (items/consumables.ts). */
registerPassive(SKILL.SM_RECOVERY)
// ref: swordman/bash.cpp:26-29; passive presence enables Bash's additional stun roll below.
registerPassive(145)

/**
 * Bash: 100% + 30% per level, and the hit chance gains 5% of itself per level (bash.cpp:12-21). Above level 5,
 * learned Fatal Blow enables the reference base-level-scaled stun chance (bash.cpp:26-29).
 */
registerSkill(SKILL.SM_BASH, {
  use(ctx) {
    if (ctx.target !== null && weaponHit(ctx, ctx.target, { ratioPercent: 100 + 30 * ctx.level, hitPercent: 5 * ctx.level })>0 && ctx.level>5 && (ctx.caster.skills?.[145] ?? 0)>0)
      applyStatus(ctx.step,ctx.target,'Stun',{source:ctx.caster,level:ctx.level,durationMs:skillLevel(ctx.skill.duration2,ctx.level) ?? 0,ratePer10000:(ctx.level-5)*ctx.caster.level*10})
  }
})

/**
 * Provoke: the monster's attack goes up and its defences down for 30 seconds (the numbers are in
 * statuses/buffs.ts). It cannot be used on bosses or on the Undead element, and otherwise works with a chance of
 * 70% + 3% per level + the user's base level − the target's level (provoke.cpp:23-28). When it works the monster
 * goes for the user (provoke.cpp:38-42; `forceTarget`, fight/monster-target.ts).
 */
registerSkill(SKILL.SM_PROVOKE, {
  usableOn(_caster, target) {
    // A rule list cannot ask about the monster yet, so a monster that is already provoked is left alone.
    return target.monsterClass !== 'Boss' && target.element !== 'Undead' && target.statuses[STATUS.provoke] === undefined
  },
  use(ctx) {
    const target = ctx.target
    if (target === null) return
    const chance = 70 + 3 * ctx.level + ctx.caster.level - target.level
    if (ctx.rng.int(0, 99) >= chance) return
    giveStatus(ctx, target)
    if (target.kind === 'monster' && isOnPlayerSide(ctx.enc, ctx.caster)) forceTarget(ctx.step, target, ctx.caster.id)
  }
})

/**
 * Magnum Break: every monster in the fight takes 100% + 20% per level as Fire, with the hit chance raised by 10%
 * of itself per level; then the user has a fire bonus on its own attacks for 10 seconds (magnum.cpp:17-30, 44-57).
 * The reference gives monsters two cells away 100% + 10% per level; without positions everyone counts as next
 * to the user.
 */
registerSkill(SKILL.SM_MAGNUM, {
  use(ctx) {
    for (const enemy of enemiesOf(ctx)) weaponHit(ctx, enemy, { ratioPercent: 100 + 20 * ctx.level, hitPercent: 10 * ctx.level })
    giveStatus(ctx, ctx.caster, skillLevel(ctx.skill.duration2,ctx.level) ?? 0)
  }
})

/** Endure: magic defence + level until 7 hits by monsters or the time is up (statuses/buffs.ts; status.cpp:10856-10857). */
registerSkill(SKILL.SM_ENDURE, {
  use(ctx) {
    giveStatus(ctx, ctx.caster, undefined, { hitsLeft: ENDURE_HITS })
  }
})

// ref: swordman/autoberserk.cpp:20-25; status.cpp:10873-10875 overrides duration to infinite.
registerSkill(146,{use(ctx){
  if(hasStatus(ctx.caster,'AutoBerserk'))endStatuses(ctx.step,ctx.caster,['AutoBerserk'])
  else applyStatus(ctx.step,ctx.caster,'AutoBerserk',{source:ctx.caster,level:ctx.level,durationMs:Number.MAX_SAFE_INTEGER-ctx.nowMs,ratePer10000:10000})
}})
