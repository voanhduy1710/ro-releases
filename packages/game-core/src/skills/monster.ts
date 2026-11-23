import { ELEMENTS } from '@ro-idle/game-data'
import { physicalDamage } from '../combat/physical.ts'
import { reportDeath } from '../fight/damage.ts'
import { endStatuses } from '../fight/status-changes.ts'
import type { Combatant } from '../state/types.ts'
import { applyStatus } from '../statuses/engine.ts'
import { breakEquip, type GearPart } from '../statuses/gear-break.ts'
import { bonusValue } from '../equipment/bonus-set.ts'
import { tuning } from '../tuning.ts'
import { miscDamage } from './generic.ts'
import { changeMonster, joinMonster, lineParams, registerMonsterSkill, removeMonster } from './monster-ai.ts'
import { enemiesOf, healFighter, magicHit, reportSkillDamage, weaponHit } from './pipeline.ts'
import type { SkillContext } from './registry.ts'
import { skillLevel } from './level.ts'
import { knockBack } from './zones.ts'
import '../statuses/monster.ts'

/**
 * The monsters' own skills (NPC_*, reference/src/map/skills/npc/*.cpp) and a monster's Teleport. They are in the
 * monster registry of skills/monster-ai.ts, never in the players' one. Areas hit every enemy (plan default).
 */

type Inflict = { status: string; ratePer10000(level: number): number; vals?(ctx: SkillContext): number[] }
type Attack = {
  ratio?(level: number): number
  /** `hit_rate += hit_rate × this / 100` (modifyHitRate). */
  hitPercent?: number
  inflict?: Inflict
  area?: boolean
  after?(ctx: SkillContext, target: Combatant, dealt: number): void
}

function areaOf(ctx: SkillContext, area: boolean | undefined): Combatant[] {
  if (area === true || (ctx.skill.splashArea[ctx.level - 1] ?? 0) !== 0) return enemiesOf(ctx)
  return ctx.target === null || ctx.target === ctx.caster ? [] : [ctx.target]
}

function inflictOn(ctx: SkillContext, target: Combatant, inflict: Inflict, durationMs = ctx.skill.duration2[ctx.level - 1] ?? 0): boolean {
  if (target.hp <= 0) return false
  return applyStatus(ctx.step, target, inflict.status, {
    source: ctx.caster, level: ctx.level, durationMs, ratePer10000: inflict.ratePer10000(ctx.level),
    ...(inflict.vals === undefined ? {} : { vals: inflict.vals(ctx) })
  })
}

/** A WeaponSkillImpl / magic `skill_attack` with the skill's ratio and additional effect (skill_additional_effect). */
function attack(skillId: number, options: Attack): void {
  registerMonsterSkill(skillId, {
    use(ctx) {
      for (const target of areaOf(ctx, options.area)) {
        if (target.hp <= 0) continue
        const ratioPercent = options.ratio?.(ctx.level) ?? 100
        const dealt = ctx.skill.type === 'Magic'
          ? magicHit(ctx, target, { ratioPercent })
          : weaponHit(ctx, target, { ratioPercent, ...(options.hitPercent === undefined ? {} : { hitPercent: options.hitPercent }), ignoreFlee: ctx.skill.damageFlags.includes('IgnoreFlee') })
        if (dealt > 0) {
          if (options.inflict !== undefined) inflictOn(ctx, target, options.inflict)
          knockBack(ctx.step, target, ctx.skill.knockback[ctx.level - 1] ?? 0)
        }
        options.after?.(ctx, target, dealt)
      }
    }
  })
}

// --- Element attacks: +100% per level above 1, hit +20% ---------------------------------------------------------
// ref: skills/npc/fireattributeattack.cpp:13-19 and the water, earth, wind, poison, holy, shadow, ghost and undead
// attribute attacks (same lines in each file).
for (const id of [184, 185, 186, 187, 188, 189, 190, 191, 347]) attack(id, { ratio: (level) => 100 + 100 * (level - 1), hitPercent: 20 })
// ref: skills/npc/randomattack.cpp:13-15; battle.cpp:3491-3492 rolls the element (skills/pipeline.ts elementOf).
attack(183, { ratio: (level) => 100 + 100 * (level - 1) })

// --- Status attacks: 100%, hit +20%, the status at 20% per level --------------------------------------------------
// ref: skills/npc/poisonattack.cpp, blindattack.cpp, silenceattack.cpp, stunattack.cpp, curseattack.cpp,
// sleepattack.cpp, bleeding.cpp: sc_start(..., 20*skill_lv, ..., skill_get_time2) and hit_rate += hit_rate*20/100.
for (const [id, status] of [[176, 'Poison'], [177, 'Blind'], [178, 'Silence'], [179, 'Stun'], [181, 'Curse'], [182, 'Sleep'], [660, 'Bleeding']] as const) {
  attack(id, { hitPercent: 20, inflict: { status, ratePer10000: (level) => 20 * level * 100 } })
}
// ref: skills/npc/petrifyattack.cpp:12-17: Stone after a wait (the wait is the first duration, as Stone Curse).
registerMonsterSkill(180, {
  use(ctx) {
    const target = ctx.target
    if (target === null || target === ctx.caster) return
    const dealt = weaponHit(ctx, target, { ratioPercent: 100, hitPercent: 20 })
    if (dealt <= 0) return
    const wait = ctx.skill.duration1[ctx.level - 1] ?? 0, total = ctx.skill.duration2[ctx.level - 1] ?? 0
    inflictOn(ctx, target, { status: 'StoneWait', ratePer10000: (level) => 20 * level * 100, vals: () => [Math.max(1, total - wait)] }, wait)
  }
})
// ref: skills/npc/criticalwounds.cpp:12-13: always, no hit bonus.
attack(673, { inflict: { status: 'Criticalwound', ratePer10000: () => 10000 } })
// ref: skills/npc/undeadattributechange.cpp:12-17: Undead at 10% per level, hit +20%.
attack(348, { hitPercent: 20, inflict: { status: 'Changeundead', ratePer10000: (level) => 10 * level * 100 } })
// ref: skills/npc/crossofdarkness.cpp:12-17: 100% + 35% per level, Blind at 3% per level.
attack(338, { ratio: (level) => 100 + 35 * level, inflict: { status: 'Blind', ratePer10000: (level) => 3 * level * 100 } })
// ref: skills/npc/spiritdestruction.cpp:12-40: SP damage 12/16/25/50/100% of max SP (status_percent_damage, a
// negative rate is of the maximum), hit +20%.
attack(159, {
  hitPercent: 20,
  after(ctx, target, dealt) {
    if (dealt <= 0 || target.hp <= 0) return
    const rate = [12, 16, 25, 50, 100][ctx.level - 1] ?? ctx.level
    target.sp -= Math.min(target.sp, Math.trunc((target.maxSp * rate) / 100))
  }
})
// ref: skills/npc/breakarmor.cpp, breakhelm.cpp, breakshield.cpp: skill_break_equip at 150 per level in 10,000.
for (const [id, part] of [[344, 'armor'], [345, 'helm'], [346, 'shield']] as const) {
  attack(id, { after(ctx, target, dealt) { if (dealt > 0) breakEquip(ctx.step, ctx.caster, target, [part as GearPart], 150 * ctx.level) } })
}

// --- Plain weapon attacks ---------------------------------------------------------------------------------------
// ref: skills/npc/piercingattack.cpp:13-15 (75%; IgnoreDefense in the data).
attack(158, { ratio: () => 75 })
// ref: skills/npc/multistageattack.cpp:13-15 (100% + 25% per level; two shown hits in the data).
attack(171, { ratio: (level) => 100 + 25 * level })
// ref: skill_factory_npc.cpp (WeaponSkillImpl): NPC_GUIDEDATTACK (IgnoreFlee) and NPC_RANGEATTACK at 100%.
attack(172, {})
attack(160, {})
// ref: skills/npc/splashattack.cpp:12-16: 100% around the target.
attack(174, { area: true })
// ref: battle.cpp:3022-3023: NPC_CRITICALSLASH is always critical (and so always lands); IgnoreDefense in the data.
registerMonsterSkill(170, {
  use(ctx) {
    const target = ctx.target
    if (target === null || target === ctx.caster || target.hp <= 0) return
    const damage = physicalDamage(ctx.caster, target, { critical: true, skill: { skillId: ctx.skill.id, level: ctx.level, ratioPercent: 100, hits: 1, element: ctx.caster.weapon.element } }, ctx.rng, ctx.data)
    reportSkillDamage(ctx, target, true, damage)
  }
})

// --- Breaths: hit chance doubled, +100% per level above 1, along a line (every enemy here) ----------------------
// ref: skills/npc/firebreath.cpp, darknessbreath.cpp, acidbreath.cpp (Poison 70%).
attack(654, { ratio: (level) => 100 + 100 * (level - 1), hitPercent: 100, area: true })
attack(658, { ratio: (level) => 100 + 100 * (level - 1), hitPercent: 100, area: true })
attack(657, { ratio: (level) => 100 + 100 * (level - 1), hitPercent: 100, area: true, inflict: { status: 'Poison', ratePer10000: () => 7000 } })

// --- Drains --------------------------------------------------------------------------------------------------
function drain(ctx: SkillContext, dealt: number): void {
  if (dealt > 0 && ctx.caster.hp > 0) healFighter(ctx, ctx.caster, dealt)
}
// ref: skills/npc/suckingblood.cpp:13-25: +100% per level above 1, the caster heals what it dealt.
attack(199, { ratio: (level) => 100 + 100 * (level - 1), after: (ctx, _target, dealt) => drain(ctx, dealt) })
// ref: skills/npc/energydrain.cpp:13-25: magic, +100% per level, the caster heals what it dealt.
attack(200, { ratio: (level) => 100 + 100 * level, after: (ctx, _target, dealt) => drain(ctx, dealt) })

// --- Around the caster -----------------------------------------------------------------------------------------
// ref: skills/npc/hellsjudgement.cpp:12-21: +100% per level above 1, Curse always.
attack(662, { ratio: (level) => 100 + 100 * (level - 1), area: true, inflict: { status: 'Curse', ratePer10000: () => 10000 } })
// ref: skills/npc/pulsestrike.cpp:12-19: +100% per level above 1.
attack(661, { ratio: (level) => 100 + 100 * (level - 1), area: true })
// ref: skills/npc/vampiregift.cpp:12-28: +100% per level (1 to 5, repeating), the caster heals each hit.
attack(679, { ratio: (level) => 100 + (((level - 1) % 5) + 1) * 100, area: true, after: (ctx, _target, dealt) => drain(ctx, dealt) })

// --- Magic ---------------------------------------------------------------------------------------------------
// ref: skills/npc/soulstrikeofdarkness.cpp, darknessjupitel.cpp: skill_attack(BF_MAGIC) at 100% per hit.
attack(340, {})
attack(341, {})
// ref: skills/npc/darkbreath.cpp:12-18, battle.cpp:5927-5928: half the time nothing; else magic of the target's HP
// times (level ≤ 5 ? 100 / (2 × (6 − level)) : 50) / 100, no MATK and no MDEF.
registerMonsterSkill(202, {
  use(ctx) {
    const target = ctx.target
    if (target === null || target === ctx.caster || target.hp <= 0) return
    if (ctx.rng.int(0, 1) === 0) return
    const rate = ctx.level <= 5 ? Math.trunc(100 / (2 * (6 - ctx.level))) : 50
    magicHit(ctx, target, { ratioPercent: 100, fixedDamage: Math.trunc((target.hp * rate) / 100) })
  }
})

// --- Statuses on the caster ------------------------------------------------------------------------------------
function selfStatus(skillId: number, name: string, vals: (ctx: SkillContext) => number[], level?: (ctx: SkillContext) => number): void {
  registerMonsterSkill(skillId, {
    use(ctx) {
      applyStatus(ctx.step, ctx.caster, name, { source: ctx.caster, level: level?.(ctx) ?? ctx.level, durationMs: skillLevel(ctx.skill.duration1, ctx.level) ?? 0, ratePer10000: 10000, noRateDef: true, noTickDef: true, vals: vals(ctx) })
    }
  })
}
// ref: skills/npc/powerup.cpp:12-13 (ATK +200%, hit +100%), agilityup.cpp:12-13 (flee +100%).
selfStatus(349, 'Powerup', () => [200, 100])
selfStatus(350, 'Agiup', () => [50, 100])
// ref: skill_factory_npc.cpp StatusSkillImpl: NPC_DEFENDER (Armor), NPC_BARRIER, NPC_KEEPING.
selfStatus(205, 'Armor', () => [8])
selfStatus(204, 'Barrier', () => [])
selfStatus(201, 'Keeping', () => [])
// ref: skills/npc/stoneskin.cpp:12-13.
selfStatus(675, 'Armorchange', () => [20, -20])
// ref: skills/npc/attributechange.cpp and the *attributechange.cpp files: sc_start2(level, skill element);
// status.cpp:10937-10950: no element (Neutral) is a random one, level 1 a random level 1 to 4, at most 4.
// Same status as the Sage's element change (statuses/jobs/sage.ts): vals [element index], the status level is the
// element level.
for (const id of [161, 162, 163, 164, 165, 166, 167, 168, 169]) {
  selfStatus(id, 'Elementalchange', (ctx) => {
    const listed = skillLevel(ctx.skill.element, ctx.level)
    let element = ELEMENTS.indexOf(listed as (typeof ELEMENTS)[number])
    if (element <= 0) element = ctx.rng.int(0, ELEMENTS.length - 1)
    return [element]
  }, (ctx) => ctx.level === 1 ? 1 + ctx.rng.int(0, 3) : Math.min(ctx.level, 4))
}

// --- On every enemy around ---------------------------------------------------------------------------------------
// ref: skills/npc/widesilence.cpp:12-24 and widefreeze, widebleeding, widepetrify, widesleep, widecurse, widestun,
// slowcast: sc_start2(src, target, the skill's status, 100, level, src->id, skill_get_time2).
for (const [id, status] of [[663, 'Silence'], [664, 'Freeze'], [665, 'Bleeding'], [668, 'Sleep'], [677, 'Curse'], [678, 'Stun'], [672, 'Slowcast']] as const) {
  registerMonsterSkill(id, { use(ctx) { for (const target of enemiesOf(ctx)) inflictOn(ctx, target, { status, ratePer10000: () => 10000 }) } })
}
registerMonsterSkill(666, {
  use(ctx) {
    const wait = ctx.skill.duration1[ctx.level - 1] ?? 0, total = ctx.skill.duration2[ctx.level - 1] ?? 0
    for (const target of enemiesOf(ctx)) inflictOn(ctx, target, { status: 'StoneWait', ratePer10000: () => 10000, vals: () => [Math.max(1, total - wait)] }, wait)
  }
})
// ref: skills/npc/dragonfear.cpp:12-27: one of Stun, Silence, Confusion, Bleeding from a random start, the next on a
// failure; the duration is the second duration of level (index + 1).
registerMonsterSkill(659, {
  use(ctx) {
    const list = ['Stun', 'Silence', 'Confusion', 'Bleeding']
    for (const target of enemiesOf(ctx)) {
      const first = ctx.rng.int(0, list.length - 1)
      let i = first
      while (!inflictOn(ctx, target, { status: list[i]!, ratePer10000: () => 10000 }, ctx.skill.duration2[i] ?? 0)) {
        i = (i + 1) % list.length
        if (i === first) break
      }
    }
  }
})
// ref: skills/npc/widesouldrain.cpp:12-14: SP damage of (level 1 to 5) × 20% of the current SP.
registerMonsterSkill(680, {
  use(ctx) {
    for (const target of enemiesOf(ctx)) target.sp -= Math.trunc((target.sp * (((ctx.level - 1) % 5) + 1) * 20) / 100)
  }
})
// ref: skills/npc/lick.cpp:12-16: 100 SP (status_zap(target, 0, 100)), Stun at 20% per level.
registerMonsterSkill(206, {
  use(ctx) {
    const target = ctx.target
    if (target === null || target === ctx.caster || target.hp <= 0) return
    target.sp = Math.max(0, target.sp - 100)
    inflictOn(ctx, target, { status: 'Stun', ratePer10000: (level) => 20 * level * 100 })
  }
})
// ref: skills/npc/darkblessing.cpp:12-14, status.cpp:11483-11486: Coma at 50 + 5% per level: 1 HP; val2 = level keeps SP.
registerMonsterSkill(203, {
  use(ctx) {
    const target = ctx.target
    if (target === null || target === ctx.caster || target.hp <= 0) return
    // Coma has no duration of its own; one millisecond stands for "at once" and it ends straight away.
    if (applyStatus(ctx.step, target, 'Coma', { source: ctx.caster, level: ctx.level, durationMs: 1, ratePer10000: (50 + 5 * ctx.level) * 100 })) endStatuses(ctx.step, target, ['Coma'])
  }
})

// --- Healing, dying --------------------------------------------------------------------------------------------
// ref: skills/npc/fullheal.cpp:12-24: not on a status-immune target (status_isimmune, status.cpp:9285-9301: a player
// whose gear takes gtb_sc_immunity 50% of magic); the whole HP back; a monster's damage log is cleared.
registerMonsterSkill(687, {
  use(ctx) {
    const target = ctx.target ?? ctx.caster
    if (target.kind === 'player' && bonusValue(target.bonuses, 'magicImmunityPercent') >= 50) return
    if (target.hp > 0) healFighter(ctx, target, target.maxHp - target.hp)
    if (target.kind === 'monster') ctx.enc.damageBy[target.id] = {}
  }
})
// ref: skills/npc/suicidebombing.cpp:12-47, battle.cpp:6403-6404: misc damage of the caster's HP to everyone around
// (plan default: the party; the other monsters are not hit), then it dies, giving its exp and drops.
registerMonsterSkill(173, {
  use(ctx) {
    const amount = ctx.caster.hp
    for (const target of enemiesOf(ctx)) miscDamage(ctx, target, amount)
    ctx.caster.hp = 0
    reportDeath(ctx.step, ctx.caster)
  }
})
// ref: skills/npc/npcsuicide.cpp:12-15: it dies, and neither exp nor drops are given.
registerMonsterSkill(175, {
  use(ctx) {
    ctx.caster.hp = 0
    reportDeath(ctx.step, ctx.caster)
    removeMonster(ctx.step, ctx.caster, 'suicide')
  }
})

// --- Summons -------------------------------------------------------------------------------------------------
/**
 * mob.cpp:3944-4040 (`mob_summonslave`): `amount` monsters from the line's list, round robin; with fewer than the
 * list, the round starts at a random entry. A slave of NPC_SUMMONSLAVE has the caster as its master.
 */
export function summon(ctx: SkillContext, ids: readonly number[], amount: number, slaves: boolean): void {
  let count = 0
  while (count < 5 && count < ids.length && ctx.data.mob(ids[count]!) !== undefined) count++
  if (count < 1) return
  let k = 0
  if (amount > 0 && amount < count) {
    k = ctx.rng.int(0, count - 1)
    amount += k
  }
  for (; k < amount; k++) joinMonster(ctx.step, ids[k % count]!, slaves ? ctx.caster.id : null, ctx.skill.id)
}

// ref: skills/npc/followersummons.cpp:12-17: as many slaves as the level.
registerMonsterSkill(196, { use(ctx) { summon(ctx, lineParams(ctx), ctx.level, true) } })
// ref: skills/npc/monstersummons.cpp:12-17: as NPC_SUMMONSLAVE, but they have no master.
registerMonsterSkill(209, { use(ctx) { summon(ctx, lineParams(ctx), ctx.level, false) } })
// ref: skills/npc/metamorphosis.cpp:12-22, mob.cpp:3657-3675 (`mob_random_class`): one random id of the list to
// become; above level 1, level − 1 more monsters of the list join first.
registerMonsterSkill(193, {
  use(ctx) {
    const ids = lineParams(ctx)
    let count = 0
    while (count < 5 && count < ids.length && ctx.data.mob(ids[count]!) !== undefined) count++
    const becomes = count < 1 ? undefined : ids[ctx.rng.int(0, count - 1)]
    if (ctx.level > 1) summon(ctx, ids, ctx.level - 1, false)
    if (becomes !== undefined) changeMonster(ctx.step, ctx.caster, becomes)
  }
})

// --- Shows ---------------------------------------------------------------------------------------------------
// ref: skills/npc/emotion.cpp:12-50, emotionon.cpp: the emotion of the line's first parameter. The mode changes of
// the other parameters are left out (no map: chase and loot modes do nothing here).
for (const id of [197, 474]) {
  registerMonsterSkill(id, {
    use(ctx) {
      const emotion = lineParams(ctx)[0]
      if (emotion !== undefined) ctx.emit({ kind: 'emotion', atMs: ctx.nowMs, partyId: ctx.step.partyId, sourceId: ctx.caster.id, emotion })
    }
  })
}

// --- Teleport ------------------------------------------------------------------------------------------------
// ref: skills/acolyte/teleport.cpp:44-45 (unit_warp for a monster): it leaves the fight (no exp, no drops). Plan
// default: an MVP ignores it (tuning.mvpIgnoresTeleport).
registerMonsterSkill(26, {
  use(ctx) {
    const mob = ctx.caster.mobId === null ? undefined : ctx.data.mob(ctx.caster.mobId)
    if (mob === undefined || (mob.isMvp && tuning.mvpIgnoresTeleport)) return
    removeMonster(ctx.step, ctx.caster, 'teleport')
  }
})
