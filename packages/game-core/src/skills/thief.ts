import { SKILL } from './ids.ts'
import { weaponHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'

/** Thief skills (reference/src/map/skills/thief/). */

/** Double Attack (`resolveNormalAttack`, combat/physical.ts) and Improve Dodge (`passiveAdjustments`, derive/passives.ts). */
registerPassive(SKILL.TF_DOUBLE)
registerPassive(SKILL.TF_MISS)

/**
 * Envenom: a 100% Poison attack plus 15 damage per level that is dealt even when the attack misses, the element
 * table applied to the sum once more (reference/src/map/battle.cpp:3720-3724). The poisoning itself
 * (envenom.cpp:13-17) is an ailment and comes with stage 5.
 */
registerSkill(SKILL.TF_POISON, {
  use(ctx) {
    if (ctx.target !== null) weaponHit(ctx, ctx.target, { ratioPercent: 100, flatBonus: 15 * ctx.level })
  }
})
