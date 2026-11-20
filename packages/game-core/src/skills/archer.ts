import { SKILL } from './ids.ts'
import { enemiesOf, giveStatus, weaponHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'

/** Archer skills (reference/src/map/skills/archer/). Both attack skills need a bow and arrows, which the data says. */

/** Owl's Eye (DEX) and Vulture's Eye (HIT, and reach with a bow): `passiveAdjustments`, derive/passives.ts. */
registerPassive(SKILL.AC_OWL)
registerPassive(SKILL.AC_VULTURE)

/** Improve Concentration: AGI and DEX up by a percentage for the skill's duration (statuses/buffs.ts; concentration.cpp:13-21). */
registerSkill(SKILL.AC_CONCENTRATION, {
  use(ctx) {
    giveStatus(ctx, ctx.caster)
  }
})

/** Double Strafe: two hits of 100% + 10% per level above the first (doublestrafe.cpp:9-11). */
registerSkill(SKILL.AC_DOUBLE, {
  use(ctx) {
    if (ctx.target !== null) weaponHit(ctx, ctx.target, { ratioPercent: 100 + 10 * (ctx.level - 1) })
  }
})

/** Arrow Shower: 75% + 5% per level to every monster in the fight (arrowshower.cpp:11-17, the Pre-Renewal line). */
registerSkill(SKILL.AC_SHOWER, {
  use(ctx) {
    for (const enemy of enemiesOf(ctx)) weaponHit(ctx, enemy, { ratioPercent: 75 + 5 * ctx.level })
  }
})
