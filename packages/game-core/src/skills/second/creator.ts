import { registerSkill } from '../registry.ts'
import { requiredItems } from '../pipeline.ts'
import { miscDamage } from '../generic.ts'
import { alliesInArea } from '../area.ts'
import { SKILL } from '../ids.ts'
import { applyStatus, hasStatus } from '../../statuses/engine.ts'
import { breakEquip, wears, type GearPart } from '../../statuses/gear-break.ts'
import { modifierExactly } from '../../equipment/bonus-set.ts'
import { tuning } from '../../tuning.ts'
import { giveHealing, potionAmounts, PROTECTION, refundCast } from './alchemist.ts'

/** Creator (reference/src/map/skills/merchant/). Plant Cultivation, Aid Berserk Potion and the brewing skills are not here. */

const CR_SLIMPITCHER = 478
const AM_POTIONPITCHER = 231
const AM_LEARNINGPOTION = 227

/**
 * Slim Pitcher (merchant/aidcondensedpotion.cpp:67-133, 9-56): the level's slim potion (Red at 1-5, Yellow at 6-9,
 * White at 10: `skill_lv % 11 - 1`) is rolled once and raised by 10 × Slim Pitcher + 10 × Potion Pitcher +
 * 5 × Potion Research percent; then each ally in the splash (the plan: the whole party) gets it × its own VIT
 * (INT for SP) and, a player, its recovery skills. A monster throws the level's listed potion at + 100%.
 */
registerSkill(CR_SLIMPITCHER, {
  use(ctx) {
    const paid = ctx.caster.kind === 'player' ? requiredItems(ctx.skill, ctx.level)[0] : ctx.skill.requires.items[ctx.level - 1]
    const item = paid === undefined ? undefined : ctx.data.item(paid.itemId)
    if (item === undefined) return
    const potion = potionAmounts(item, ctx)
    let bonus = 100
    if (ctx.caster.kind === 'player') {
      const skills = ctx.caster.skills ?? {}
      bonus += (skills[CR_SLIMPITCHER] ?? 0) * 10 + (skills[AM_POTIONPITCHER] ?? 0) * 10 + (skills[AM_LEARNINGPOTION] ?? 0) * 5
        + modifierExactly(ctx.caster.bonuses, 'skillHealPercent', ctx.skill.id)
    } else bonus += ctx.skill.maxLevel * 10
    const potionHp = Math.trunc((potion.hp * bonus) / 100)
    const potionSp = Math.trunc((potion.sp * bonus) / 100)
    if (potionHp <= 0 && potionSp <= 0) return
    const allies = ctx.caster.kind === 'player' ? alliesInArea(ctx.enc, ctx.caster, tuning.allyPartyRadius) : ctx.enc.monsters.filter((m) => m.hp > 0)
    for (const target of allies) {
      let hp = Math.trunc((potionHp * (100 + target.stats.vit * 2)) / 100)
      let sp = Math.trunc((potionSp * (100 + target.stats.int * 2)) / 100)
      if (target.kind === 'player') {
        const received = modifierExactly(target.bonuses, 'skillHealReceivedPercent', ctx.skill.id)
        if (hp !== 0) hp = Math.trunc((hp * (100 + (target.skills?.[SKILL.SM_RECOVERY] ?? 0) * 10 + received)) / 100)
        if (sp !== 0) sp = Math.trunc((sp * (100 + (target.skills?.[SKILL.MG_SRECOVERY] ?? 0) * 10 + received)) / 100)
      }
      if (hp > 0 || sp > 0) giveHealing(ctx, target, hp, sp)
    }
  }
})

const ALL_PARTS: GearPart[] = ['weapon', 'shield', 'armor', 'helm']

/**
 * Full Chemical Protection (merchant/fullprotection.cpp:9-29): every slot a player target wears gets its
 * protection; a player's cast with nothing to protect (or on a monster) fails and gives the Glistening Coat back.
 */
registerSkill(479, {
  // Repair after 0.3.0: a rule passes over a target whose worn slots are all protected already (see `chemicalProtection`).
  usableOn: (caster, target, _enc, _level, _selected, _data, _character, world) =>
    caster.kind !== 'player' || (target.kind === 'player' &&
      (world === undefined || ALL_PARTS.some((part) => wears({ world }, target, part) && !hasStatus(target, PROTECTION[part])))),
  use(ctx) {
    const target = ctx.target
    if (target === null) return
    let given = 0
    for (const part of ALL_PARTS) {
      if (target.kind !== 'player' || !wears(ctx.step, target, part)) continue
      applyStatus(ctx.step, target, PROTECTION[part], { source: ctx.caster, level: ctx.level, durationMs: ctx.skill.duration1[ctx.level - 1] ?? 0, ratePer10000: 10000 })
      given++
    }
    if (ctx.caster.kind === 'player' && given === 0) refundCast(ctx)
  }
})

/**
 * Acid Demonstration (pre-renewal battle.cpp:6463-6470, BF_MISC): 7 × VIT × INT² / (10 × (VIT + INT)) per hit with
 * the target's VIT and the caster's INT, halved against a player; the data's hit count is the level. A hit that
 * lands may break the weapon, then the armour, at 100 × level per 10000 (aciddemonstration.cpp:37-39).
 */
registerSkill(490, {
  use(ctx) {
    const target = ctx.target
    if (target === null) return
    const vit = target.stats.vit
    const int = ctx.caster.stats.int
    let amount = vit + int !== 0 ? Math.trunc((7 * vit * int * int) / (10 * (vit + int))) : 0
    if (target.kind === 'player') amount = Math.trunc(amount / 2)
    if (miscDamage(ctx, target, amount) <= 0) return
    breakEquip(ctx.step, ctx.caster, target, ['weapon', 'armor'], 100 * ctx.level)
  }
})
