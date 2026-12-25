import type { Mob } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { SKILL } from './ids.ts'
import { weaponHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'
import { ratioSkill, statusSkill, miscDamage } from './generic.ts'
import { applyStatus } from '../statuses/engine.ts'
import { endStatuses } from '../fight/status-changes.ts'
import { bonusValue } from '../equipment/bonus-set.ts'
import type { FightStep } from '../fight/world.ts'
import type { Combatant } from '../state/types.ts'

/** Thief skills (reference/src/map/skills/thief/). */

/** Double Attack (`resolveNormalAttack`, combat/physical.ts) and Improve Dodge (`passiveAdjustments`, derive/passives.ts). */
registerPassive(SKILL.TF_DOUBLE)
registerPassive(SKILL.TF_MISS)

/** `Combatant.stolen` bits: an item was taken (or stealing gave up), zeny was taken. */
export const STOLEN_ITEM = 1
export const STOLEN_COIN = 2

/**
 * `pc_steal_item`, pre-renewal (pc.cpp:6814-6905): one try per use; a monster that gave an item (or cannot give
 * one) is never robbed again. Rate = (DEX − target DEX) / 2 + 6 × level + 4 + gear, each drop line in order is
 * rolled at line rate × rate / 100 out of 10,000 and the first success is taken. `pc_additem` puts the item in the
 * thief's inventory; here it is loot, which "goes straight into one storage" (design 6.6), as the monster's drops do.
 * `skill_steal_max_tries` is 0 (conf/battle/skill.conf:240), so failing tries never close a monster.
 * The line rate is the data's, without the account's drop-rate setting, which a fight cannot see.
 */
export function stealItem(step: FightStep, thief: Combatant, target: Combatant, level: number): boolean {
  if (target.kind !== 'monster' || target.mobId === null || ((target.stolen ?? 0) & STOLEN_ITEM) !== 0) return false
  // A target under an OPT1 state other than Burning (stone, freeze, stun, sleep) cannot be robbed this time.
  if (Object.keys(target.statuses).some((name) => { const opt1 = step.data.status(name)?.opt1; return opt1 != null && opt1 !== 'Burning' })) return false
  const mob = step.data.mob(target.mobId)
  if (mob === undefined) return false
  if (mob.immunities.statusEffects || mob.raceGroups.includes('Treasure')) {
    target.stolen = (target.stolen ?? 0) | STOLEN_ITEM
    return false
  }
  const rate = Math.trunc((thief.stats.dex - target.stats.dex) / 2) + level * 6 + 4 + bonusValue(thief.bonuses, 'stealRate')
  if (rate < 1) return false
  step.world?.stealTried?.(mob, rate)
  const drop = mob.drops.find((line) => canBeStolen(line, step.data) && step.rng.int(0, 9999) < (line.rate * rate) / 100)
  if (drop === undefined) return false
  target.stolen = (target.stolen ?? 0) | STOLEN_ITEM
  step.world?.stole?.(step, mob.id, drop.itemId)
  return true
}

const canBeStolen = (line: Mob['drops'][number], data: GameData): boolean => !line.stealProtected && data.item(line.itemId) !== undefined

/** The chance (0 to 1) that one try of `stealItem` at `rate` percent takes each item of the monster, by item id. */
export function stealChances(mob: Mob, rate: number, data: GameData): Map<number, number> {
  const chances = new Map<number, number>()
  let nothingYet = 1
  for (const line of mob.drops) {
    if (!canBeStolen(line, data)) continue
    // `int(0, 9999) < x` for a rate of x out of 10,000, which need not be whole.
    const taken = Math.min(1, Math.max(0, Math.ceil((line.rate * rate) / 100)) / 10_000)
    if (taken > 0) chances.set(line.itemId, (chances.get(line.itemId) ?? 0) + nothingYet * taken)
    nothingYet *= 1 - taken
  }
  return chances
}

// ref: thief/steal.cpp:13-22; pc.cpp:6814-6905. Builder's call: a rule does not aim it at a monster already robbed.
registerSkill(50, {
  usableOn: (_caster, target) => target.kind === 'monster' && ((target.stolen ?? 0) & STOLEN_ITEM) === 0,
  use(ctx) { if (ctx.target !== null) stealItem(ctx.step, ctx.caster, ctx.target, ctx.level) }
})

// ref: thief/hiding.cpp:12-23 (toggle); upkeep, reveal and targeting live in statuses/stealth.ts and skills/hiding.ts.
statusSkill(51, { toggle: true })

/**
 * Envenom: a 100% Poison attack plus 15 damage per level that is dealt even when the attack misses, the element
 * table applied to the sum once more (reference/src/map/battle.cpp:3720-3724); a hit poisons at (4 × level + 10)%
 * for the skill's second duration (thief/envenom.cpp:13-17).
 */
registerSkill(SKILL.TF_POISON, {
  use(ctx) {
    if (ctx.target === null) return
    const outcome = { hit: false }
    weaponHit(ctx, ctx.target, { ratioPercent: 100, flatBonus: 15 * ctx.level, outcome })
    if (outcome.hit && ctx.target.hp > 0)
      applyStatus(ctx.step, ctx.target, 'Poison', { source: ctx.caster, level: ctx.level, durationMs: ctx.skill.duration2[ctx.level - 1] ?? 0, ratePer10000: (4 * ctx.level + 10) * 100 })
  }
})

// ref: thief/detoxify.cpp:12-16.
registerSkill(53, {
  use(ctx) { endStatuses(ctx.step, ctx.target ?? ctx.caster, ['Poison', 'Dpoison']) }
})

// ref: thief/sandattack.cpp:12-19: 130%, Blind 20% from a player (15% otherwise) for the second duration.
ratioSkill(149, { ratio: () => 130, inflict: { status: 'Blind', ratePer10000: (_level, ctx) => (ctx.caster.kind === 'player' ? 2000 : 1500) } })

// ref: battle.cpp:6343-6347 (50 fixed misc damage from a player, 30 from anything else); thief/stonefling.cpp:13-23: Stun 3%, else Blind 3%.
registerSkill(152, {
  use(ctx) {
    const target = ctx.target
    if (target === null || miscDamage(ctx, target, ctx.caster.kind === 'player' ? 50 : 30) <= 0 || target.hp <= 0) return
    const options = { source: ctx.caster, level: ctx.level }
    if (ctx.caster.kind === 'player') {
      if (!applyStatus(ctx.step, target, 'Stun', { ...options, durationMs: ctx.skill.duration1[ctx.level - 1] ?? 0, ratePer10000: 300 }))
        applyStatus(ctx.step, target, 'Blind', { ...options, durationMs: ctx.skill.duration2[ctx.level - 1] ?? 0, ratePer10000: 300 })
    } else applyStatus(ctx.step, target, 'Stun', { ...options, durationMs: ctx.skill.duration1[ctx.level - 1] ?? 0, ratePer10000: 500 })
  }
})
