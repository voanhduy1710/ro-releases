import { homunculusOf } from '../companions/fields.ts'
import { HLIF_BRAIN } from '../companions/homunculus.ts'
import { isCompanionFighter, ownerKey } from '../companions/ids.ts'
import { reportDeath } from '../fight/damage.ts'
import { changeTarget } from '../fight/monster-target.ts'
import { endStatuses } from '../fight/status-changes.ts'
import type { Combatant } from '../state/types.ts'
import '../statuses/homunculus.ts'
import { healAmount } from './acolyte.ts'
import { miscDamage } from './generic.ts'
import { skillLevel } from './level.ts'
import { enemiesOf, giveStatus, healFighter, magicHit, weaponHit } from './pipeline.ts'
import { registerPassive, registerSkill } from './registry.ts'
import type { SkillContext, SkillHandler } from './registry.ts'

/**
 * The homunculus skills (stage 6 Task 5), handlers following reference/src/map/skills/homunculus/, Pre-Renewal, used
 * through the stage 5 pipeline with the homunculus as the caster (companions/homunculus-turn.ts picks them). Also the
 * Alchemist's homunculus skills of stage 5's stage-6 list: Resurrect Homunculus, and Bioethics and Call Homunculus as
 * passive gates of `createHomunculus`.
 *
 * Left out (skills/skip-list.ts): Urgent Escape (`HLIF_AVOID`) only changes walking speed (status.cpp:8163-8164).
 * Castling keeps its taunt and drops the swap of places, which needs a map.
 *
 * A homunculus's after-cast delay is kept apart from its attacks, as the reference does: the delay blocks its skills
 * (`skill_blockhomun_start` with the delay, skill.cpp:5091-5095, and `canact_tick`, 5075-5076) but not its normal
 * attacks (`skill_delay_attack_enable: yes`, conf/battle/skill.conf:64; unit.cpp:3233). So `delayMs` is 0 for a
 * homunculus and the delay goes into `Combatant.skillReadyAtMs` when the skill lands (`companionSkillLanded`). A
 * mercenary's delay works the same way (`skill_delayfix` into `canact_tick`, skill.cpp:5075-5076).
 */

export const HOMUNCULUS_SKILL = {
  HLIF_HEAL: 8001,
  HLIF_AVOID: 8002,
  HLIF_BRAIN: 8003,
  HLIF_CHANGE: 8004,
  HAMI_CASTLE: 8005,
  HAMI_DEFENCE: 8006,
  HAMI_SKIN: 8007,
  HAMI_BLOODLUST: 8008,
  HFLI_MOON: 8009,
  HFLI_FLEET: 8010,
  HFLI_SPEED: 8011,
  HFLI_SBR44: 8012,
  HVAN_CAPRICE: 8013,
  HVAN_CHAOTIC: 8014,
  HVAN_INSTRUCT: 8015,
  HVAN_EXPLOSION: 8016
} as const

const AM_BIOETHICS = 238
const AM_CALLHOMUN = 243
const AM_RESURRECTHOMUN = 247
/** `HOMGRADE_HATE_WITH_PASSION`'s lowest intimacy (homunculus.cpp:41-42). */
const HATE_WITH_PASSION = 100
/** `HOMGRADE_HATE`'s lowest intimacy: S.B.R.44 needs more than "hate with passion" (skill.cpp:1010-1014). */
const HATE = 400
/** `hvan_explosion_intimate: 45000` (conf/battle/homunc.conf:45; skill.cpp:1016-1020). */
const EXPLOSION_INTIMACY = 45_000

/** Delays to block a companion's skills with once its skill has landed (read by the companion's turn). */
const landed = new WeakMap<Combatant, number>()

/**
 * The companion's skill landed now: until when its skills are blocked by the skill's delay (`skill_get_delay`, no
 * DEX or gear for a homunculus or a mercenary; skill.cpp:5075-5076, 5094). Undefined when none of its skills landed
 * since the last call.
 */
export function companionSkillLanded(caster: Combatant): number | undefined {
  const until = landed.get(caster)
  landed.delete(caster)
  return until
}

/** The homunculus's name for `companionSkillLanded`. */
export const homunculusSkillLanded = companionSkillLanded

/**
 * A skill a companion (a homunculus, or a mercenary: stage 6 Task 6, skills/mercenary.ts) uses: its handler, with the
 * delay kept for the skills only (see above). Anyone else's delay is the handler's own.
 */
export function companionSkill(skillId: number, handler: SkillHandler): void {
  registerSkill(skillId, {
    ...handler,
    delayMs: (caster, level, listed) => (isCompanionFighter(caster) ? 0 : (handler.delayMs?.(caster, level, listed) ?? listed)),
    use(ctx) {
      if (isCompanionFighter(ctx.caster)) {
        landed.set(ctx.caster, ctx.nowMs + Math.max(skillLevel(ctx.skill.afterCastDelay, ctx.level) ?? 0, 0))
      }
      handler.use(ctx)
    }
  })
}

const homunculusSkill = companionSkill

/** The owner of a homunculus caster as a fighter in this fight (alive or not); undefined for anyone else. */
function ownerFighter(ctx: SkillContext): Combatant | undefined {
  if (ctx.caster.kind !== 'homunculus') return undefined
  const id = ownerKey(ctx.caster.id)
  return ctx.enc.players.find((player) => player.id === id)
}

/** The monsters going for `fighter` (`battle_gettargeted`, battle.cpp:78-127: one at random among them). */
function targetingMonsters(ctx: SkillContext, fighter: Combatant): Combatant[] {
  return ctx.enc.monsters.filter((monster) => monster.hp > 0 && monster.targetId === fighter.id)
}

function oneAtRandom(ctx: SkillContext, fighters: Combatant[]): Combatant | null {
  if (fighters.length === 0) return null
  // ref: src/map/battle.cpp:126 (`bl_list[rnd()%c]`)
  return fighters[ctx.rng.int(0, fighters.length - 1)] ?? null
}

/** Sets the homunculus's intimacy in its record (S.B.R.44, Self-Destruction). */
function setIntimacy(ctx: SkillContext, intimacy: number): void {
  if (ctx.caster.kind === 'homunculus') ctx.step.world?.setHomunculusIntimacy?.(ownerKey(ctx.caster.id), intimacy)
}

function intimacyOf(ctx: { step: SkillContext['step'] }, caster: Combatant): number {
  if (caster.kind !== 'homunculus') return 0
  const owner = ctx.step.world?.character(ownerKey(caster.id))
  return owner === undefined ? 0 : (homunculusOf(owner)?.intimacy ?? 0)
}

// --- Lif ------------------------------------------------------------------------------------------------------------

/**
 * Healing Touch: aimed at the owner (unit.cpp:2176-2186), a Heal of its level (`skill_calc_heal`, skill.cpp:586-601,
 * Brain Surgery + 2 × level % for a homunculus) that ends Bite Scar (homunculus_healingtouch.cpp:15-46). Its
 * Condensed Red Potion comes from the owner's bag (`skill_check_condition_mercenary`, skill.cpp:3552-3640).
 */
homunculusSkill(HOMUNCULUS_SKILL.HLIF_HEAL, {
  use(ctx) {
    const owner = ownerFighter(ctx) ?? ctx.caster
    if (owner.hp <= 0) return
    endStatuses(ctx.step, owner, ['Bitescar'])
    healFighter(ctx, owner, healAmount(ctx, owner, false))
  }
})

/** Brain Surgery: max SP (combatant.ts `homunculusMaxPools`) and Healing Touch's bonus (acolyte.ts `healAmount`). */
registerPassive(HLIF_BRAIN)

/**
 * Mental Charge: full HP and SP first (`status_percent_heal(target, 100, 100)`, Pre-Renewal), then the `Change`
 * status (homunculus_change.cpp:13-19; statuses/homunculus.ts). It cannot be started again while it lasts
 * (`Fail: Change`, statuses.json).
 */
homunculusSkill(HOMUNCULUS_SKILL.HLIF_CHANGE, {
  usableOn: (caster) => caster.statuses.Change === undefined,
  use(ctx) {
    const self = ctx.caster
    healFighter(ctx, self, self.maxHp - self.hp)
    self.sp = self.maxSp
    giveStatus(ctx, self)
  }
})

// --- Amistr ---------------------------------------------------------------------------------------------------------

/**
 * Castling: with a chance of 20 × level %, one monster going for the owner turns to the homunculus
 * (homunculus_castling.cpp:13-36, `unit_changetarget_sub`). The swap of places has no meaning without a map.
 */
homunculusSkill(HOMUNCULUS_SKILL.HAMI_CASTLE, {
  use(ctx) {
    const owner = ownerFighter(ctx)
    if (owner === undefined || owner === ctx.caster) return
    // ref: src/map/skills/homunculus/homunculus_castling.cpp:14 (`rnd_chance(20 * skill_lv, 100)`)
    if (ctx.rng.int(0, 99) >= 20 * ctx.level) return
    const monster = oneAtRandom(ctx, targetingMonsters(ctx, owner))
    if (monster !== null) changeTarget(ctx.step, monster, ctx.caster.id)
  }
})

/** Amistr Bulwark: its status on the owner and on itself (homunculus_defense.cpp:13-20). */
homunculusSkill(HOMUNCULUS_SKILL.HAMI_DEFENCE, {
  use(ctx) {
    const owner = ownerFighter(ctx)
    if (owner !== undefined && owner !== ctx.caster && owner.hp > 0) giveStatus(ctx, owner)
    giveStatus(ctx, ctx.caster)
  }
})

/** Adamantium Skin: DEF and max HP (combatant.ts). */
registerPassive(HOMUNCULUS_SKILL.HAMI_SKIN)

/** Blood Lust: its status on itself (`StatusSkillImpl`, skill_factory_homunculus.cpp). */
homunculusSkill(HOMUNCULUS_SKILL.HAMI_BLOODLUST, {
  use(ctx) {
    giveStatus(ctx, ctx.caster)
  }
})

// --- Filir ----------------------------------------------------------------------------------------------------------

/** Moonlight: a weapon skill of 100 + 10 + 110 × level % (homunculus_moonlight.cpp:9-11), its hits as the data says. */
homunculusSkill(HOMUNCULUS_SKILL.HFLI_MOON, {
  use(ctx) {
    if (ctx.target !== null) weaponHit(ctx, ctx.target, { ratioPercent: 100 + 10 + 110 * ctx.level })
  }
})

/** Flitting and Accelerated Flight: their statuses on itself (`StatusSkillImpl`). */
homunculusSkill(HOMUNCULUS_SKILL.HFLI_FLEET, { use: (ctx) => giveStatus(ctx, ctx.caster) })
homunculusSkill(HOMUNCULUS_SKILL.HFLI_SPEED, { use: (ctx) => giveStatus(ctx, ctx.caster) })

/**
 * S.B.R.44: a weapon skill whose base damage is the homunculus's intimacy (times 100, battle.cpp:4130-4132), at
 * 100 + 100 × (level − 1) % (homunculus_sbr44.cpp:25-27). A hit that does damage drops intimacy to 1.00, "hate
 * with passion" (homunculus_sbr44.cpp:12-22, skill.cpp:3171-3172). Not usable at that grade (skill.cpp:1010-1014).
 */
homunculusSkill(HOMUNCULUS_SKILL.HFLI_SBR44, {
  usableOn: (_caster, _target, _enc, _level, _selected, _data, character) => (character?.homunculus?.intimacy ?? 0) >= HATE,
  use(ctx) {
    if (ctx.target === null) return
    const intimacy = intimacyOf(ctx, ctx.caster)
    if (intimacy < HATE) return
    const damage = weaponHit(ctx, ctx.target, { ratioPercent: 100 + 100 * (ctx.level - 1), fixedDamage: intimacy })
    if (damage > 0) setIntimacy(ctx, HATE_WITH_PASSION)
  }
})

// --- Vanilmirth -----------------------------------------------------------------------------------------------------

/** Caprice's four bolts, one at random (homunculus_caprice.cpp:13-17). */
const CAPRICE_BOLTS = ['MG_COLDBOLT', 'MG_FIREBOLT', 'MG_LIGHTNINGBOLT', 'WZ_EARTHSPIKE'] as const

/**
 * Caprice: one of Cold Bolt, Fire Bolt, Lightning Bolt and Earth Spike at random (`rnd() % 4`), dealt as that skill
 * at Caprice's level (`skill_attack` with the bolt's id): 100% a hit, its hits and element (mage.ts, wizard.ts).
 */
homunculusSkill(HOMUNCULUS_SKILL.HVAN_CAPRICE, {
  use(ctx) {
    if (ctx.target === null) return
    const name = CAPRICE_BOLTS[ctx.rng.int(0, CAPRICE_BOLTS.length - 1)] ?? 'MG_COLDBOLT'
    const bolt = ctx.data.skillByName(name)
    if (bolt === undefined) return
    magicHit({ ...ctx, skill: bolt }, ctx.target, { ratioPercent: 100 })
  }
})

/** Chaotic Blessings' chances by level: itself, else its owner (homunculus_benedictionofchaos.cpp:17-33). */
const CHAOTIC_SELF: readonly number[] = [20, 50, 25, 50, 34]
const CHAOTIC_OWNER: readonly number[] = [50, 60, 75, 54, 67]

/**
 * Chaotic Blessings: a roll of 1-100 picks itself, its owner or a monster going for its owner (itself when there is
 * none), which gets a Heal of a random level from 1 to the skill's (homunculus_benedictionofchaos.cpp:35-56).
 */
homunculusSkill(HOMUNCULUS_SKILL.HVAN_CHAOTIC, {
  use(ctx) {
    const chance = ctx.rng.int(1, 100)
    const owner = ownerFighter(ctx)
    let target: Combatant | null
    if (chance <= (CHAOTIC_SELF[ctx.level - 1] ?? 0)) target = ctx.caster
    else if (chance <= (CHAOTIC_OWNER[ctx.level - 1] ?? 0)) target = owner ?? null
    else target = owner === undefined ? null : oneAtRandom(ctx, targetingMonsters(ctx, owner))
    // Only a missing target falls back to itself (homunculus_benedictionofchaos.cpp:47-50); a dead owner is still
    // picked, and status_heal does nothing to the dead (status.cpp:1812), so the roll is spent for nothing.
    if (target === null) target = ctx.caster
    const level = ctx.rng.int(1, ctx.level)
    if (target.hp > 0) healFighter(ctx, target, healAmount({ ...ctx, level }, target, false))
  }
})

/** Instruction Change: STR and INT (combatant.ts). */
registerPassive(HOMUNCULUS_SKILL.HVAN_INSTRUCT)

/**
 * Self-Destruction: every monster takes misc damage of max HP × (50 + 50 × level) % (battle.cpp:6535-6537), as the
 * data's flags say; intimacy drops to 1.00 and the homunculus dies (homunculus_bioexplosion.cpp:13-27). The
 * reference kills it 1.5 s later (`skill_addtimerskill`, skill.cpp:3911-3912); here at once (builder's call: in that
 * time it is unable to act anyway). Needs intimacy 450.00 (skill.cpp:1016-1020).
 */
homunculusSkill(HOMUNCULUS_SKILL.HVAN_EXPLOSION, {
  usableOn: (_caster, _target, _enc, _level, _selected, _data, character) => (character?.homunculus?.intimacy ?? 0) >= EXPLOSION_INTIMACY,
  use(ctx) {
    const self = ctx.caster
    if (intimacyOf(ctx, self) < EXPLOSION_INTIMACY) return
    const amount = Math.trunc((self.maxHp * (50 + 50 * ctx.level)) / 100)
    for (const monster of enemiesOf(ctx)) miscDamage(ctx, monster, amount)
    setIntimacy(ctx, HATE_WITH_PASSION)
    self.hp = 0
    reportDeath(ctx.step, self)
  }
})

/** The intimacy a homunculus needs for S.B.R.44 and Self-Destruction (for the homunculus turn). */
export function sacrificeIntimacyNeed(skillId: number): number {
  return skillId === HOMUNCULUS_SKILL.HVAN_EXPLOSION ? EXPLOSION_INTIMACY : skillId === HOMUNCULUS_SKILL.HFLI_SBR44 ? HATE : 0
}

// --- The Alchemist's homunculus skills ------------------------------------------------------------------------------

/** Bioethics and Call Homunculus: gates of `createHomunculus` (companions/homunculus.ts); Call Homunculus is automatic. */
registerPassive(AM_BIOETHICS)
registerPassive(AM_CALLHOMUN)

/**
 * Resurrect Homunculus: a dead homunculus stands up with 20 × level % of its max HP, its SP as it was
 * (homunculusresurrection.cpp:13-23, `hom_ressurect(sd, 20 * skill_lv)`; status_revive, status.cpp:1983-2013), and
 * joins the fight. Only usable while the caster's homunculus is dead (homunculus.cpp:1304-1305).
 */
registerSkill(AM_RESURRECTHOMUN, {
  usableOn: (_caster, _target, _enc, _level, _selected, _data, character) => character?.homunculus?.alive === false,
  use(ctx) {
    if (ctx.caster.kind !== 'player') return
    if (ctx.step.world?.reviveHomunculus?.(ctx.caster.id, 20 * ctx.level, ctx.nowMs) === true) ctx.step.companionsChanged = true
  }
})
