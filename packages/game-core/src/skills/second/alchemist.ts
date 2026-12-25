import type { Item } from '@ro-idle/game-data'
import { registerSkill, type SkillContext } from '../registry.ts'
import { registerPassive } from '../passives.ts'
import { healFighter, itemRequirements, requiredItems, weaponHit } from '../pipeline.ts'
import { groundDamageSkill } from '../generic.ts'
import { SKILL } from '../ids.ts'
import { applyStatus } from '../../statuses/engine.ts'
import { breakEquip, wears, type GearPart } from '../../statuses/gear-break.ts'
import { evalAmount } from '../../equipment/amounts.ts'
import { modifierExactly } from '../../equipment/bonus-set.ts'
import type { Combatant } from '../../state/types.ts'

/**
 * Alchemist (reference/src/map/skills/merchant/). Pharmacy, the Twilight brews, Bioethics, the homunculus skills,
 * Cannibalize, Sphere Mine, Berserk Pitcher and Rest are not here.
 */

// ref: battle.cpp:2359-2362 (pre-renewal): + 3 per level with a one- or two-handed axe.
registerPassive(226, { mastery: (level, _self, _target, weapon) => (weapon === '1hAxe' || weapon === '2hAxe' ? 3 * level : 0) })
// ref: pc.cpp:10700, 10727 (+ 5% per level to potions, items/consumables.ts); its share of Potion Pitcher and Slim
// Pitcher is below and in skills/second/creator.ts.
registerPassive(227, {})

const AM_POTIONPITCHER = 231
const AM_LEARNINGPOTION = 227

// ref: merchant/bomb.cpp:9-27 (pre-renewal): a zone that hits every second with 100 + 20 × level percent, and may
// break the weapon of what it hits at 100 × level per 10000. The plan's area rule: every enemy.
groundDamageSkill(229, {
  ratio: (level) => 100 + 20 * level,
  after(ctx, target, dealt) { if (dealt > 0) breakEquip(ctx.step, ctx.caster, target, ['weapon'], 100 * ctx.level) }
})

// ref: merchant/acidterror.cpp:15-17 (ratio 50 + 50 × level), 21-27 (Bleeding at 3 × level %, then armour break at
// 100 × the skill's first duration, which the data keeps as 3, 7, 10, 12, 13); battle.cpp:4228-4231 and 3399 in
// combat/physical.ts. The data flags make it ignore Flee and DEF.
registerSkill(230, {
  use(ctx) {
    const target = ctx.target
    if (target === null) return
    if (weaponHit(ctx, target, { ratioPercent: 50 + 50 * ctx.level, ignoreFlee: ctx.skill.damageFlags.includes('IgnoreFlee') }) <= 0) return
    applyStatus(ctx.step, target, 'Bleeding', { source: ctx.caster, level: ctx.level, durationMs: ctx.skill.duration2[ctx.level - 1] ?? 0, ratePer10000: 3 * ctx.level * 100 })
    breakEquip(ctx.step, ctx.caster, target, ['armor'], 100 * (ctx.skill.duration1[ctx.level - 1] ?? 0))
  }
})

/** What one potion's script gives (`potion_hp`, `potion_sp`, `potion_per_hp`, `potion_per_sp`), rolled in script order. */
export function potionAmounts(item: Item, ctx: SkillContext): { hp: number; sp: number; perHp: number; perSp: number } {
  const result = { hp: 0, sp: 0, perHp: 0, perSp: 0 }
  const character = ctx.step.world?.character(ctx.caster.id)
  if (character === undefined) return result
  const scope = { character, data: ctx.data, worn: [], refine: 0 }
  for (const effect of item.effects) {
    if (effect.kind === 'itemHeal') {
      result.hp += evalAmount(effect.hp, scope, ctx.rng)
      result.sp += evalAmount(effect.sp, scope, ctx.rng)
    } else if (effect.kind === 'percentHeal') {
      result.perHp += evalAmount(effect.hp, scope, ctx.rng)
      result.perSp += evalAmount(effect.sp, scope, ctx.rng)
    }
  }
  return result
}

/** HP and SP go onto the target, up to its maxima (`status_heal`). The HP part is shown as a heal. */
export function giveHealing(ctx: SkillContext, target: Combatant, hp: number, sp: number): void {
  if (target.hp <= 0) return
  if (hp > 0 || sp <= 0) healFighter(ctx, target, Math.max(hp, 0))
  if (sp > 0) target.sp += Math.min(sp, target.maxSp - target.sp)
}

const MONSTER_PITCH = [45, 105, 175, 325]

/**
 * Potion Pitcher (merchant/aidpotion.cpp:26-150, pre-renewal). A player throws the level's potion (Red, Orange,
 * Yellow, White, Blue: `skill_lv % 11 - 1`, already paid by the pipeline): its rolled amount × (100 + 10 × Potion
 * Pitcher + 5 × Potion Research)%, then the target's VIT (INT for SP) and, for a player, its recovery skills; or
 * the percentage of the target's maximum for a percent potion. A monster's throw has its own table.
 */
registerSkill(AM_POTIONPITCHER, {
  usableOn: (caster, target) => caster.kind === target.kind,
  use(ctx) {
    const target = ctx.target
    if (target === null || target.hp <= 0) return
    let hp = 0
    let sp = 0
    const player = target.kind === 'player'
    if (ctx.caster.kind === 'player') {
      const paid = requiredItems(ctx.skill, ctx.level)[0]
      const item = paid === undefined ? undefined : ctx.data.item(paid.itemId)
      if (item === undefined) return
      const potion = potionAmounts(item, ctx)
      const skills = ctx.caster.skills ?? {}
      const skillBonus = 100 + (skills[AM_POTIONPITCHER] ?? 0) * 10 + (skills[AM_LEARNINGPOTION] ?? 0) * 5
      const bonus = 100
      if (potion.perHp > 0 || potion.perSp > 0) {
        hp = Math.trunc((Math.trunc((target.maxHp * potion.perHp) / 100) * skillBonus * bonus) / 10000)
        if (player) sp = Math.trunc((Math.trunc((target.maxSp * potion.perSp) / 100) * skillBonus * bonus) / 10000)
      } else {
        if (potion.hp > 0) {
          hp = Math.trunc((potion.hp * skillBonus * bonus) / 10000)
          hp = Math.trunc((hp * (100 + target.stats.vit * 2)) / 100)
          if (player) hp = Math.trunc((hp * (100 + (target.skills?.[SKILL.SM_RECOVERY] ?? 0) * 10)) / 100)
        }
        if (potion.sp > 0) {
          sp = Math.trunc((potion.sp * skillBonus * bonus) / 10000)
          sp = Math.trunc((sp * (100 + target.stats.int * 2)) / 100)
          if (player) sp = Math.trunc((sp * (100 + (target.skills?.[SKILL.MG_SRECOVERY] ?? 0) * 10)) / 100)
        }
      }
      const gear = modifierExactly(ctx.caster.bonuses, 'skillHealPercent', ctx.skill.id)
      if (gear !== 0) { hp += Math.trunc((hp * gear) / 100); sp += Math.trunc((sp * gear) / 100) }
    } else {
      hp = MONSTER_PITCH[Math.min(ctx.level, 4) - 1] ?? 325
      hp = Math.trunc(((hp + ctx.rng.int(0, ctx.level * 20)) * (150 + ctx.level * 10)) / 100)
      hp = Math.trunc((hp * (100 + target.stats.vit * 2)) / 100)
      if (player) hp = Math.trunc((hp * (100 + (target.skills?.[SKILL.SM_RECOVERY] ?? 0) * 10)) / 100)
    }
    if (player) {
      const received = modifierExactly(target.bonuses, 'skillHealReceivedPercent', ctx.skill.id)
      if (received !== 0) { hp += Math.trunc((hp * received) / 100); sp += Math.trunc((sp * received) / 100) }
    }
    giveHealing(ctx, target, hp, sp)
  }
})

/** Gives back the items a failed cast really paid (`SKILL_NOCONSUME_REQ`), after any gemstone waiver. */
export function refundCast(ctx: SkillContext): void {
  for (const item of itemRequirements(ctx.skill, ctx.level, ctx.caster)) ctx.refundItem?.(item.itemId, item.amount)
}

export const PROTECTION: Record<GearPart, string> = { weapon: 'Cp_Weapon', shield: 'Cp_Shield', armor: 'Cp_Armor', helm: 'Cp_Helm' }

/**
 * Chemical Protection of one slot (merchant/alchemicalweapon.cpp, synthesizedshield.cpp, syntheticarmor.cpp,
 * biochemicalhelm.cpp): a player's cast fails, giving back the Glistening Coat, unless the target is a player who
 * wears something there. The status keeps that slot from breaking (statuses/gear-break.ts).
 */
function chemicalProtection(skillId: number, part: GearPart): void {
  registerSkill(skillId, {
    // Repair after 0.3.0: a rule passes over a target with nothing there. The cast only failed and gave the coat back, so
    // "Self lacks Cp_Shield" on somebody without a shield was cast again and again, and nothing else was done.
    usableOn: (caster, target, _enc, _level, _selected, _data, _character, world) =>
      caster.kind !== 'player' || (target.kind === 'player' && (world === undefined || wears({ world }, target, part))),
    use(ctx) {
      const target = ctx.target
      if (target === null) return
      if (ctx.caster.kind === 'player' && (target.kind !== 'player' || !wears(ctx.step, target, part))) { refundCast(ctx); return }
      applyStatus(ctx.step, target, PROTECTION[part], { source: ctx.caster, level: ctx.level, durationMs: ctx.skill.duration1[ctx.level - 1] ?? 0, ratePer10000: 10000 })
    }
  })
}
chemicalProtection(234, 'weapon')
chemicalProtection(235, 'shield')
chemicalProtection(236, 'armor')
chemicalProtection(237, 'helm')
