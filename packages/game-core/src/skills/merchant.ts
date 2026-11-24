import { SKILL } from './ids.ts'
import { enemiesOf, weaponHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'
import { registerPassive as registerPassiveEffect } from './passives.ts'
import { statusSkill } from './generic.ts'
import { knockBack } from './zones.ts'
import { registerStatus } from '../statuses/registry.ts'
import { tuning } from '../tuning.ts'

/** Merchant skills (reference/src/map/skills/merchant/). */

/** Enlarge Weight Limit: `passiveAdjustments`, derive/passives.ts. */
registerPassive(SKILL.MC_INCCARRY)
/** Discount and Overcharge change shop prices: `buyPrice` and `sellPrice` below, for the shop rules to call. */
registerPassive(SKILL.MC_DISCOUNT)
registerPassive(SKILL.MC_OVERCHARGE)
/** Weapon Refine (`WS_WEAPONREFINE`, 477): read by the refine command, `refineQuote` in gear/refine.ts. */
registerPassive(SKILL.WS_WEAPONREFINE)

/**
 * The cart's capacity, in `Item.weight` units: `max_cart_weight: 8000` (conf/battle/player.conf:140) × 10
 * (battle.cpp:8970). The plan rents the cart for free once Pushcart is learned (`rentalsFree`, checked in
 * skills/pipeline.ts) and adds its capacity to what the character may carry instead of a separate cart inventory.
 */
export const CART_CAPACITY = 80000

// ref: pc.cpp:11270 (a cart needs Pushcart). Plan: free cart, its capacity added to the weight limit.
registerPassiveEffect(39, { bonuses: () => [{ kind: 'maxWeight', value: CART_CAPACITY }] })

/** Mammonite: 100% + 50% per level; the zeny it throws is its cost in the data (mammonite.cpp:9-11). */
registerSkill(SKILL.MC_MAMMONITE, {
  use(ctx) {
    if (ctx.target !== null) weaponHit(ctx, ctx.target, { ratioPercent: 100 + 50 * ctx.level })
  }
})

/**
 * Weight in the cart for the cart skills. The plan counts the cart as full (`cartAlwaysFull`); without it the
 * cart holds nothing, since nothing is ever put in it here.
 */
export function cartWeight(): number {
  return tuning.cartAlwaysFull ? CART_CAPACITY : 0
}

// ref: merchant/cartrevolution.cpp:13-17 (150% + 100% × weight / capacity), battle.cpp:3692-3696 (always Neutral);
// skill.cpp:2637-2640 knock-back. The 3×3 splash hits every enemy by the plan's area rule.
registerSkill(153, {
  use(ctx) {
    const neutral = { ...ctx, skill: { ...ctx.skill, element: ctx.skill.element.map(() => 'Neutral' as const) } }
    const ratioPercent = 150 + Math.trunc((100 * cartWeight()) / CART_CAPACITY)
    for (const target of enemiesOf(ctx)) {
      if (weaponHit(neutral, target, { ratioPercent }) > 0) knockBack(ctx.step, target, ctx.skill.knockback[ctx.level - 1] ?? 0)
    }
  }
})

// ref: merchant/crazyuproar.cpp (pre-renewal is the plain self status); status.cpp:6769-6770 STR + 4.
statusSkill(155)
registerStatus('Loud', { stats(_status, stats) { stats.str += 4 } })

/** Percent off a shop price, or on top of a selling price: 5 + 2 per level, and 24 at level 10 (pc.cpp:5693, 5712). */
function tradePercent(level: number): number {
  if (level <= 0) return 0
  return 5 + level * 2 - (level === 10 ? 1 : 0)
}

/** What a shop item costs someone with this level of Discount (`pc_modifybuyvalue`, pc.cpp:5689-5703). Never below 1 zeny. */
export function buyPrice(price: number, discountLevel: number): number {
  const percent = tradePercent(discountLevel)
  return Math.max(percent === 0 ? price : Math.trunc((price * (100 - percent)) / 100), 1)
}

/** What an NPC pays someone with this level of Overcharge (`pc_modifysellvalue`, pc.cpp:5708-5720). */
export function sellPrice(price: number, overchargeLevel: number): number {
  const percent = tradePercent(overchargeLevel)
  return Math.max(percent === 0 ? price : Math.trunc((price * (100 + percent)) / 100), 0)
}
