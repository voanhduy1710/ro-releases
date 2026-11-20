import { SKILL } from './ids.ts'
import { enemiesOf, magicHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'
import type { SkillHandler } from './registry.ts'

/**
 * Mage skills (reference/src/map/skills/mage/). Hit count, element, SP, cast time and delay of every level come
 * from `skills.json`; only the damage ratio is here.
 */

/** Increase SP Recovery: faster SP regeneration while sitting (rules/rest.ts) and more from SP items (items/consumables.ts). */
registerPassive(SKILL.MG_SRECOVERY)

/**
 * Napalm Beat: 70% + 10% per level of Ghost magic to every monster in the fight, the damage divided by how many
 * there are (napalmbeat.cpp:9-11; the split is battle.cpp:5975-5980).
 */
registerSkill(SKILL.MG_NAPALMBEAT, {
  use(ctx) {
    const enemies = enemiesOf(ctx)
    for (const enemy of enemies) magicHit(ctx, enemy, { ratioPercent: 70 + 10 * ctx.level, splitAmong: enemies.length })
  }
})

/** Soul Strike: 100% per hit, one hit for every two levels; + 5% per level against the Undead element (soulstrike.cpp:11-16). */
registerSkill(SKILL.MG_SOULSTRIKE, {
  use(ctx) {
    if (ctx.target === null) return
    magicHit(ctx, ctx.target, { ratioPercent: 100 + (ctx.target.element === 'Undead' ? 5 * ctx.level : 0) })
  }
})

/** The three bolts: 100% per hit, one hit per level, in the element of the skill (firebolt.cpp:12-24 adds nothing without a status). */
const bolt: SkillHandler = {
  use(ctx) {
    if (ctx.target !== null) magicHit(ctx, ctx.target, { ratioPercent: 100 })
  }
}
registerSkill(SKILL.MG_COLDBOLT, bolt)
registerSkill(SKILL.MG_FIREBOLT, bolt)
registerSkill(SKILL.MG_LIGHTNINGBOLT, bolt)

/**
 * Fire Ball: 70% + 10% per level to every monster in the fight (fireball.cpp:11-19). The reference gives monsters
 * at the edge of the blast three quarters; without positions everyone is at its centre.
 */
registerSkill(SKILL.MG_FIREBALL, {
  use(ctx) {
    for (const enemy of enemiesOf(ctx)) magicHit(ctx, enemy, { ratioPercent: 70 + 10 * ctx.level })
  }
})

/** Thunderstorm: 80% per hit, one hit per level, to every monster in the fight (thunderstorm.cpp:16-21). */
registerSkill(SKILL.MG_THUNDERSTORM, {
  use(ctx) {
    for (const enemy of enemiesOf(ctx)) magicHit(ctx, enemy, { ratioPercent: 80 })
  }
})
