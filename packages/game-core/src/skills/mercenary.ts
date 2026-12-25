import { ownerKey } from '../companions/ids.ts'
import { reportDeath } from '../fight/damage.ts'
import { endStatuses } from '../fight/status-changes.ts'
import type { Combatant } from '../state/types.ts'
import '../statuses/mercenary.ts'
import { ratioSkill, statusSkill } from './generic.ts'
import { companionSkill } from './homunculus.ts'
import { healFighter, weaponHit } from './pipeline.ts'
import { skillHandler } from './registry.ts'
import type { SkillHandler } from './registry.ts'
import { registerZone, zoneHandler } from './zones.ts'
import { MERCENARY_CURES, MERCENARY_SKILL as M } from './mercenary-ids.ts'
// The player skills copied below, loaded first so their handlers are registered.
import './swordman.ts'
import './mage.ts'
import './archer.ts'
import './acolyte.ts'
import './second/knight.ts'
import './second/crusader.ts'
import './second/lord-knight.ts'
import './second/hunter.ts'
import './second/sniper.ts'
import './second/priest.ts'

/**
 * The mercenary skills (stage 6 Task 6), Pre-Renewal, following reference/src/map/skills/mercenary/ (the factory is
 * skill_factory_mercenary.cpp), used through the stage 5 pipeline with the mercenary as the caster
 * (companions/mercenary-turn.ts picks them). A mercenary knows each skill of its data row at the row's level.
 *
 * - A skill that copies a player skill (`MS_`, `ML_`, `MA_` names, and the `MER_` ones the reference writes as the
 *   same code: Provoke, Decrease AGI, Lex Divina, Sight, Magnificat, Kyrie Eleison, Blessing, Increase AGI, Auto
 *   Berserk) runs the stage 5 handler of that player skill (`COPIES`, each checked against its mercenary file), with
 *   the mercenary skill's own data row (SP, cast, delay, duration). A zone the handler places under the skill's id
 *   (Lex Divina's 1 s silence) gets the player skill's zone handler too.
 * - The rest have handlers here: Crash, the six cures, Scapegoat, Weapon Quicken (statuses/mercenary.ts) and Spiral
 *   Pierce, whose mercenary file differs from the Lord Knight's.
 * - Left out (skills/skip-list.ts): Sense (`MER_ESTIMATION`) only shows a monster's details to the player, and
 *   Remove Trap (`MA_REMOVETRAP`) has no trap to remove (traps go off at once), as their player skills.
 *
 * A mercenary's skill asks no weapon, ammunition or shield (`skill_check_condition_mercenary`, skill.cpp:3552-3640;
 * skills/pipeline.ts). Its after-cast delay holds its skills, not its normal attacks (`canact_tick`,
 * skill.cpp:5075-5076; `skill_delay_attack_enable: yes`), as a homunculus's (`companionSkill`, skills/homunculus.ts).
 */


/**
 * Mercenary skill → the player skill whose stage 5 handler it runs. Each line names the mercenary file it was checked
 * against (reference/src/map/skills/mercenary/) and why the player handler gives the same result.
 */
export const COPIES: Readonly<Record<number, number>> = {
  // mercenary_bash.cpp:12-20: 100 + 30 × level %, hit + 5 × level % of itself; no Fatal Blow (a mercenary has none).
  [M.MS_BASH]: 5,
  // mercenary_magnumbreak.cpp:11-41 (Pre-Renewal): 100 + 20 × level % on all around a non-player (its miscflag is
  // the inner circle's), hit + 10 × level %, then `SC_WATK_ELEMENT` (20% Fire) for duration2 (see `MAGNUM_STATUS`).
  [M.MS_MAGNUM]: 7,
  // mercenary_bowlingbash.cpp:14-16, 18-96: 100 + 40 × level %, the same collision as the Knight's.
  [M.MS_BOWLINGBASH]: 62,
  // skill_factory_mercenary.cpp: `StatusSkillImpl` for Parrying and Berserk, toggles for Auto Guard and Defender.
  [M.MS_PARRYING]: 356,
  [M.MS_BERSERK]: 359,
  [M.ML_AUTOGUARD]: 249,
  [M.ML_DEFENDER]: 257,
  // mercenary_shieldreflect.cpp:11-23: the status, refused under Dark Crow (not in this game).
  [M.MS_REFLECTSHIELD]: 252,
  // mercenary_doublestrafe.cpp:11-13: 100 + 10 × (level − 1) %.
  [M.MA_DOUBLE]: 46,
  // mercenary_arrowshower.cpp:11-17 (Pre-Renewal): 100 − 25 + 5 × level %.
  [M.MA_SHOWER]: 47,
  // mercenary_arrowrepel.cpp:11-13: 150%, the data's knock-back.
  [M.MA_CHARGEARROW]: 148,
  // mercenary_focusedarrowstrike.cpp:11-18 (Pre-Renewal): 100 + 100 + 50 × level %; the critical + 200
  // (battle.cpp:3080-3086) is for both ids. The Sniper's handler uses the monster ratio only for a monster.
  [M.MA_SHARPSHOOTING]: 382,
  // mercenary_skidtrap.cpp, mercenary_landmine.cpp:11-13 (Stun 10%), mercenary_sandman.cpp:11-13 (Sleep 10 × level
  // + 40 %), mercenary_freezingtrap.cpp:11-14 (Freeze 100% on a hit); Land Mine's damage is the same case
  // (battle.cpp:6363-6364).
  [M.MA_SKIDTRAP]: 115,
  [M.MA_LANDMINE]: 116,
  [M.MA_SANDMAN]: 119,
  [M.MA_FREEZINGTRAP]: 121,
  // mercenary_pierce.cpp:11-23: hits size + 1, 100 + 10 × level %, hit + 5 × level %.
  [M.ML_PIERCE]: 56,
  // mercenary_brandishspear.cpp:11-27, 35-62: a non-player hits with miscflag 0, so every target takes the inner
  // ratio (100 + 20 × level, + ½, ¼, ⅛ of it above levels 3, 6, 9), as the Knight's handler deals it.
  [M.ML_BRANDISH]: 57,
  // mercenary_sacrifice.cpp:12-41: the Crusader's Devotion, on its owner only (`DEVOTION_OWNER_ONLY`).
  [M.ML_DEVOTION]: 255,
  // mercenary_magnificat.cpp:12-24: itself and its owner's party. The player handler gives it to every ally in the
  // fight, which here is the same set: a fight's allies are the owner's party and its companions (batch review L-9).
  [M.MER_MAGNIFICAT]: 74,
  // mercenary_sight.cpp:12-16: `SC_SIGHT` on itself, as Sight.
  [M.MER_SIGHT]: 10,
  // mercenary_provoke.cpp:12-43: 70 + 3 × level + own level − target level %, not on the status-immune or Undead.
  [M.MER_PROVOKE]: 6,
  // skill_factory_mercenary.cpp: `StatusSkillImpl(MER_AUTOBERSERK, true)`, a toggle as Auto Berserk's.
  [M.MER_AUTOBERSERK]: 146,
  // mercenary_decreaseagi.cpp:12-17: 50 + 3 × level + (level + INT) / 5 %.
  [M.MER_DECAGI]: 30,
  // mercenary_lexdivina.cpp:12-22; skill.cpp:3758-3759 (Silence 1 s later, rate 100, time2), 4689-4697.
  [M.MER_LEXDIVINA]: 76,
  // mercenary_kyrieeleison.cpp:12-16, mercenary_blessing.cpp:12-27, mercenary_increaseagility.cpp:12-27.
  [M.MER_KYRIE]: 73,
  [M.MER_BLESSING]: 34,
  [M.MER_INCAGI]: 29
}

/**
 * Magnum Break's after-effect for a mercenary: the data names the Renewal status (`Sub_Weaponproperty`), the
 * Pre-Renewal code starts `SC_WATK_ELEMENT` (mercenary_magnumbreak.cpp:33-38). The damage rules read it for players
 * only (combat/physical.ts, battle.cpp:3754-3764), so on a mercenary it changes nothing, as in the reference.
 */
const MAGNUM_STATUS = 'Watk_Element'

/** The mercenary's owner as a fighter in this fight (alive or not); undefined for anyone else. */
function ownerFighter(enc: { players: Combatant[] }, caster: Combatant): Combatant | undefined {
  if (caster.kind !== 'mercenary') return undefined
  const id = ownerKey(caster.id)
  return enc.players.find((player) => player.id === id)
}

/** Devotion by a mercenary: only its owner (`mer != dstsd->md`, mercenary_sacrifice.cpp:30-34). */
function ownerOnly(handler: SkillHandler): SkillHandler {
  return {
    ...handler,
    usableOn: (caster, target, enc, level, selected, data, character, world) =>
      (caster.kind !== 'mercenary' || target.id === ownerKey(caster.id)) &&
      (handler.usableOn?.(caster, target, enc, level, selected, data, character, world) ?? true),
    use(ctx) {
      if (ctx.caster.kind === 'mercenary' && ctx.target?.id !== ownerKey(ctx.caster.id)) return
      handler.use(ctx)
    }
  }
}

function copyOf(mercSkillId: number, playerSkillId: number): SkillHandler {
  const handler = skillHandler(playerSkillId)
  if (handler === undefined) throw new Error(`mercenary skill ${mercSkillId}: no stage 5 handler for skill ${playerSkillId}`)
  if (mercSkillId === M.MS_MAGNUM) return { ...handler, use: (ctx) => handler.use({ ...ctx, skill: { ...ctx.skill, status: MAGNUM_STATUS } }) }
  if (mercSkillId === M.ML_DEVOTION) return ownerOnly(handler)
  return handler
}

for (const [mercId, playerId] of Object.entries(COPIES)) {
  const id = Number(mercId)
  companionSkill(id, copyOf(id, playerId))
  const zone = zoneHandler(playerId)
  if (zone !== undefined) registerZone(id, zone)
}

// --- The mercenary's own skills -------------------------------------------------------------------------------------

/** Crash: 100 + 10 × level %, and a Stun of 6 × level % for duration2 on a hit (mercenary_crash.cpp:11-17). */
ratioSkill(M.MER_CRASH, { ratio: (level) => 100 + 10 * level, inflict: { status: 'Stun', ratePer10000: (level) => 6 * level * 100 } })


for (const [id, statuses] of Object.entries(MERCENARY_CURES)) {
  companionSkill(Number(id), {
    use(ctx) {
      const target = ctx.target ?? ctx.caster
      if (target.hp > 0) endStatuses(ctx.step, target, [...statuses])
    }
  })
}

/**
 * Scapegoat: the owner is healed by the mercenary's HP, then the mercenary takes its max HP and dies
 * (mercenary_scapegoat.cpp:12-18, `status_heal(master, hp, 0, 2)`, `status_damage(src, src, max_hp, …)`). Its death
 * is a mercenary's death (−1 loyalty, companions/combatant.ts).
 */
companionSkill(M.MER_SCAPEGOAT, {
  use(ctx) {
    const self = ctx.caster
    const owner = ownerFighter(ctx.enc, self)
    // A dead owner gets nothing (status_heal, status.cpp:1812), but the mercenary still dies.
    if (owner !== undefined && owner.hp > 0) healFighter(ctx, owner, self.hp)
    self.hp = 0
    reportDeath(ctx.step, self)
  }
})

/** Weapon Quicken: its status on itself (`StatusSkillImpl(MER_QUICKEN)`; statuses/mercenary.ts). */
statusSkill(M.MER_QUICKEN)
companionSkill(M.MER_QUICKEN, skillHandler(M.MER_QUICKEN) as SkillHandler)
companionSkill(M.MER_CRASH, skillHandler(M.MER_CRASH) as SkillHandler)

/**
 * Spiral Pierce by a mercenary (mercenary_spiralpierce.cpp): a plain weapon skill with no ratio of its own
 * (Pre-Renewal), no Ankle Snare and its own element, unlike the Lord Knight's file for a non-player
 * (swordman/spiralpierce.cpp:13-15, 28-40). Its base damage is the non-player one of battle.cpp:4028-4053: the attack
 * roll (`battle_calc_base_damage`), + (STR / 10)², then 125% on Small and 75% on Large targets. It takes the
 * attack-percent statuses (it is not in the list of battle.cpp:3411).
 */
companionSkill(M.ML_SPIRALPIERCE, {
  use(ctx) {
    const target = ctx.target
    if (target === null) return
    const caster = ctx.caster
    const min = Math.min(caster.atkMin, caster.atkMax)
    let base = min + (caster.atkMax > min ? ctx.rng.int(0, caster.atkMax - min - 1) : 0) + caster.baseAtk
    base += Math.trunc(caster.stats.str / 10) ** 2
    base = Math.trunc((base * (target.size === 'Small' ? 125 : target.size === 'Large' ? 75 : 100)) / 100)
    weaponHit(ctx, target, { ratioPercent: 100, fixedDamage: base })
  }
})
