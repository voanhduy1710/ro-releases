import { registerSkill } from '../registry.ts'
import { weaponHit } from '../pipeline.ts'
import { statusSkill } from '../generic.ts'
import { CART_CAPACITY, cartWeight } from '../merchant.ts'
import { applyStatus } from '../../statuses/engine.ts'
import '../../statuses/jobs/whitesmith.ts'

/** Whitesmith (reference/src/map/skills/merchant/). Upgrade Weapon and the coin and nugget crafts are not here. */

// ref: skill_factory_merchant.cpp:364-371: Meltdown, Cart Boost and Maximum Over Thrust are plain self statuses
// (statuses/jobs/whitesmith.ts; Maxoverthrust in statuses/jobs/blacksmith.ts, which also ends Over Thrust).
statusSkill(384)
statusSkill(387)
statusSkill(486)

/**
 * Cart Termination (merchant/carttermination.cpp:9-24): i = 10 × (16 − level); a player's ratio is
 * cart weight / i × 80000 / max cart weight (100% with an empty cart), a monster's 80000 / i. Stun at 5 × level %
 * after a hit that lands. Parrying, Reflect Shield and Energy Coat let it through (their status files).
 */
registerSkill(485, {
  use(ctx) {
    const target = ctx.target
    if (target === null) return
    const i = Math.max(1, 10 * (16 - ctx.level))
    const weight = cartWeight()
    const ratioPercent = ctx.caster.kind !== 'player' ? Math.trunc(80000 / i) : weight > 0 ? Math.trunc((Math.trunc(weight / i) * 80000) / CART_CAPACITY) : 100
    if (weaponHit(ctx, target, { ratioPercent }) <= 0) return
    applyStatus(ctx.step, target, 'Stun', { source: ctx.caster, level: ctx.level, durationMs: ctx.skill.duration2[ctx.level - 1] ?? 0, ratePer10000: 5 * ctx.level * 100 })
  }
})
