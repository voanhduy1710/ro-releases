import { registerSkill, type SkillContext } from '../registry.ts'
import { registerPassive } from '../passives.ts'
import { enemiesOf } from '../pipeline.ts'
import { alliesInArea } from '../area.ts'
import { placeZone, registerZone, removeZone } from '../zones.ts'
import { applyStatus, hasStatus } from '../../statuses/engine.ts'
import { statusEntry } from '../../statuses/registry.ts'
import { endStatuses } from '../../fight/status-changes.ts'
import { tuning } from '../../tuning.ts'
import '../../statuses/jobs/blacksmith.ts'

/** Blacksmith (reference/src/map/skills/merchant/). Smithing, Ore Discovery and the shop skills are not here. */

// ref: status.cpp:4279-4280 (STR + 1), 4343-4345 (pre-renewal status attack + 4); battle.cpp:5727-5728 (+ 4 flat,
// combat/physical.ts); status.cpp:11605-11606 (+10% duration of the three party buffs, below).
registerPassive(105, {
  bonuses: () => [{ kind: 'stat', stat: 'str', value: 1 }],
  modify(self) { self.baseAtk += 4 }
})
// ref: status.cpp:4480-4483 (HIT + 2 per level, pre-renewal); battle.cpp:3301-3305 (combat/hit.ts) and 5723-5724
// (combat/physical.ts).
registerPassive(107, { modify(self, level) { self.hit += 2 * level } })
// ref: status.cpp:4678-4681. Neutral resistance + level %, Fire + 5 × level %, in the gear's tables.
registerPassive(109, {
  bonuses: (level) => [
    { kind: 'damageReductionFromElement', element: 'Neutral', percent: level },
    { kind: 'damageReductionFromElement', element: 'Fire', percent: 5 * level }
  ]
})
// ref: skill.cpp:9960-9967. Dubious Salesmanship: 10% off Mammonite's zeny, in skillCost (skills/pipeline.ts).
registerPassive(1012, {})

/**
 * Adrenaline Rush, Weapon Perfection and Over Thrust share one body (merchant/adrenalinerush.cpp:9-26,
 * weaponperfection.cpp, powerthrust.cpp): a player's cast covers the party (splash -1 is the whole map: the plan's
 * party rule), each member only if it holds one of the skill's weapon types; a monster's covers itself. val2 tells
 * one's own cast (1) from a party member's (0); a received copy never replaces one's own (status.cpp:10759-10764).
 * Hilt Binding of the caster lengthens the time by a tenth (status.cpp:11605-11606).
 */
function partyBuff(skillId: number): void {
  registerSkill(skillId, {
    use(ctx: SkillContext) {
      const name = ctx.skill.status
      if (name === null) return
      const weapons = ctx.skill.requires.weapons
      let duration = ctx.skill.duration1[ctx.level - 1] ?? 0
      if (ctx.caster.kind === 'player' && (ctx.caster.skills?.[105] ?? 0) > 0) duration += Math.trunc(duration / 10)
      const targets = ctx.caster.kind === 'player' ? alliesInArea(ctx.enc, ctx.caster, tuning.allyPartyRadius) : [ctx.caster]
      for (const target of targets) {
        if (weapons !== null && target.kind === 'player' && !weapons.includes(target.weapon.type)) continue
        const own = target === ctx.caster ? 1 : 0
        const old = statusEntry(target.statuses, name)?.[1]
        if (old !== undefined && (old.vals?.[0] ?? 1) > own) continue
        applyStatus(ctx.step, target, name, { source: ctx.caster, level: ctx.level, durationMs: duration, ratePer10000: 10000, vals: [own] })
      }
    }
  })
}
partyBuff(111)
partyBuff(112)
partyBuff(113)

// ref: merchant/hammerfall.cpp:9-11,13-19; skill.cpp:3755-3757. Every enemy in the area (plan: all of them) is
// stunned one second later with chance min(20 + 10 × level, 50 + 5 × level)%.
registerZone(110, {
  tick(ctx) {
    const chance = Math.min(20 + 10 * ctx.level, 50 + 5 * ctx.level)
    for (const target of enemiesOf(ctx)) {
      applyStatus(ctx.step, target, 'Stun', { source: ctx.caster, level: ctx.level, durationMs: ctx.skill.duration2[ctx.level - 1] ?? 0, ratePer10000: chance * 100 })
    }
    removeZone(ctx.step, ctx.zone.id, 'used')
  }
})
registerSkill(110, {
  use(ctx) {
    placeZone(ctx.step, {
      skillId: 110, level: ctx.level, ownerId: ctx.caster.id, side: ctx.enc.players.includes(ctx.caster) ? 'monsters' : 'party', covers: 'all',
      targetId: null, row: null, endsAtMs: ctx.nowMs + 1000, tickMs: null, nextTickAtMs: ctx.nowMs + 1000, hitsLeft: null
    })
  }
})

// ref: skill_factory_merchant.cpp BS_MAXIMIZE StatusSkillImpl(skill_id, true): a toggle. status.cpp:10882-10891:
// a player keeps it until SP runs out, paying 1 SP every skill duration; a monster keeps it 10 seconds.
registerSkill(114, {
  use(ctx) {
    if (hasStatus(ctx.caster, 'Maximizepower')) { endStatuses(ctx.step, ctx.caster, ['Maximizepower']); return }
    const player = ctx.caster.kind === 'player'
    const interval = ctx.skill.duration1[ctx.level - 1] ?? 0
    applyStatus(ctx.step, ctx.caster, 'Maximizepower', {
      source: ctx.caster, level: ctx.level, durationMs: player ? Number.MAX_SAFE_INTEGER - ctx.nowMs : 10000, ratePer10000: 10000,
      vals: [player ? (interval > 0 ? interval : 10000) : 0]
    })
  }
})
