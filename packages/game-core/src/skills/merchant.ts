import { SKILL } from './ids.ts'
import { weaponHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'

/** Merchant skills (reference/src/map/skills/merchant/). */

/** Enlarge Weight Limit: `passiveAdjustments`, derive/passives.ts. */
registerPassive(SKILL.MC_INCCARRY)
/** Discount and Overcharge change shop prices: `buyPrice` and `sellPrice` below, for the shop rules to call. */
registerPassive(SKILL.MC_DISCOUNT)
registerPassive(SKILL.MC_OVERCHARGE)
/** Weapon Refine (`WS_WEAPONREFINE`, 477): read by the refine command, `refineQuote` in gear/refine.ts. */
registerPassive(SKILL.WS_WEAPONREFINE)

/** Mammonite: 100% + 50% per level; the zeny it throws is its cost in the data (mammonite.cpp:9-11). */
registerSkill(SKILL.MC_MAMMONITE, {
  use(ctx) {
    if (ctx.target !== null) weaponHit(ctx, ctx.target, { ratioPercent: 100 + 50 * ctx.level })
  }
})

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
