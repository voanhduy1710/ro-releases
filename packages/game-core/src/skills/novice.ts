import { SKILL } from './ids.ts'
import { healFighter } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'

/** Novice skills. */

/**
 * Basic Skill: nothing to work out here. It counts as handled so that it can be learned: its 9 points open the
 * first-job skill tree (`effectiveTree` in `character/skill-points.ts`).
 */
registerPassive(SKILL.NV_BASIC)

/** First Aid: gives the user 5 HP for 3 SP (reference/src/map/skills/novice/firstaid.cpp:12-15). */
registerSkill(SKILL.NV_FIRSTAID, {
  use(ctx) {
    healFighter(ctx, ctx.caster, 5)
  }
})
