import type { Stat } from '@ro-idle/game-data'
import { SKILL } from '../skills/ids.ts'
import type { BuildPlan } from '../state/types.ts'

/**
 * Named build plans a new character can be created with (owner decision of 2026-11-23: every new character gets an
 * automatic build plan, chosen per character at creation; there is no single global default).
 *
 * EVERY NUMBER AND EVERY ORDER IN THIS FILE IS A BUILDER'S CALL, not a rule of the reference. The owner can edit the
 * two tables at the top freely; `build-plan-presets.test.ts` checks that each plan is well formed and that every skill
 * named belongs to Novice or to the preset's first job and does something in this version.
 *
 * VIT 10 comes first in every preset but acolyte (VIT 15) on purpose: it is a survival choice for the first hour; the
 * owner can reorder it. The tail of each stat list keeps the points being spent up to base level 99 (and the 52
 * transcendent points); asking for more than the points allow is fine, the last unaffordable step just waits.
 *
 * How they read: the stat list is staged ("STR to 20, VIT to 15, ..."), so a fresh Novice with 48 points gets a
 * balanced start and the later steps come at the levels that follow. The first steps lean on VIT or AGI so that a
 * Novice survives its first hour on Prontera Field 08 (`tuning.buildPlanWaitsForCost`: a step blocked only by cost
 * keeps the points, so the order is also the order of priority). The skill list starts with Basic Skill 9, the only
 * thing a Novice can learn; steps for the first job are skipped until the character has that job (`spendByPlan`).
 */
export type BuildPlanPresetId = 'swordman' | 'mage' | 'archer' | 'acolyte' | 'merchant' | 'thief'

type Steps = [Stat, number][]

/** The stat steps of each preset, in order: [stat, value to reach]. */
const STAT_STEPS: Record<BuildPlanPresetId, Steps> = {
  // Melee STR / VIT / AGI / DEX.
  swordman: [['vit', 10], ['str', 15], ['agi', 15], ['vit', 20], ['str', 30], ['dex', 15], ['agi', 30], ['str', 50], ['vit', 40], ['dex', 30], ['agi', 50], ['str', 90], ['vit', 60], ['dex', 50], ['agi', 70]],
  // Caster INT / DEX with some VIT.
  mage: [['vit', 10], ['int', 15], ['dex', 15], ['int', 30], ['vit', 20], ['dex', 25], ['int', 50], ['agi', 20], ['vit', 30], ['dex', 40], ['int', 80], ['agi', 40], ['vit', 50], ['dex', 60], ['int', 99], ['dex', 99], ['vit', 60], ['agi', 30]],
  // Ranged DEX / AGI.
  archer: [['vit', 10], ['dex', 15], ['agi', 15], ['dex', 30], ['vit', 20], ['agi', 30], ['str', 20], ['dex', 50], ['agi', 50], ['vit', 40], ['dex', 80], ['agi', 70], ['str', 40], ['dex', 99], ['agi', 99], ['vit', 50], ['int', 30]],
  // Support INT / VIT / DEX.
  acolyte: [['vit', 15], ['int', 15], ['dex', 15], ['int', 30], ['vit', 25], ['agi', 20], ['dex', 30], ['int', 50], ['vit', 40], ['agi', 40], ['dex', 40], ['int', 80], ['vit', 60], ['int', 99], ['vit', 80], ['dex', 70], ['agi', 50]],
  // Hauler STR / VIT / DEX.
  merchant: [['vit', 10], ['str', 15], ['dex', 15], ['str', 30], ['vit', 20], ['agi', 20], ['str', 50], ['dex', 30], ['vit', 40], ['agi', 30], ['str', 80], ['dex', 50], ['vit', 60], ['str', 99], ['vit', 80], ['dex', 70], ['agi', 50]],
  // Fast AGI / STR / DEX.
  thief: [['vit', 10], ['agi', 15], ['str', 15], ['dex', 15], ['agi', 30], ['vit', 20], ['str', 30], ['dex', 30], ['agi', 60], ['vit', 40], ['str', 50], ['dex', 50], ['agi', 90], ['agi', 99], ['str', 90], ['dex', 60], ['vit', 50]]
}

/**
 * First-job skills the plans ask for although they have no handler yet: Steal 50, Hiding 51, Detoxify 53 (Thief) and
 * Pushcart 39 (Merchant). `spendByPlan` skips a step whose skill has no handler, so the points wait for the skills that
 * work; when one is built, its step starts to count. Vending and Item Appraisal are on `skills/skip-list.ts`: not listed.
 */
export const awaitingHandler: readonly number[] = [50, 51, 53, 39]

/** Basic Skill, learned first by every preset (it is the whole Novice tree a Novice can buy). */
const NOVICE_SKILLS: [number, number][] = [[SKILL.NV_BASIC, 9]]

/** The first-job skills of each preset, in order: [skill id, level to reach]. Only skills that do something today. */
const JOB_SKILLS: Record<BuildPlanPresetId, [number, number][]> = {
  swordman: [[SKILL.SM_SWORD, 10], [SKILL.SM_BASH, 10], [SKILL.SM_RECOVERY, 10], [SKILL.SM_PROVOKE, 5], [SKILL.SM_ENDURE, 5], [SKILL.SM_MAGNUM, 10], [SKILL.SM_TWOHAND, 10], [SKILL.SM_PROVOKE, 10], [SKILL.SM_ENDURE, 10]],
  mage: [[SKILL.MG_FIREBOLT, 10], [SKILL.MG_SRECOVERY, 10], [SKILL.MG_COLDBOLT, 10], [SKILL.MG_LIGHTNINGBOLT, 10], [SKILL.MG_NAPALMBEAT, 10], [SKILL.MG_SOULSTRIKE, 10], [SKILL.MG_FIREBALL, 10], [SKILL.MG_THUNDERSTORM, 10]],
  archer: [[SKILL.AC_DOUBLE, 10], [SKILL.AC_OWL, 10], [SKILL.AC_VULTURE, 10], [SKILL.AC_CONCENTRATION, 10], [SKILL.AC_SHOWER, 10]],
  acolyte: [[SKILL.AL_HEAL, 10], [SKILL.AL_DP, 10], [SKILL.AL_BLESSING, 10], [SKILL.AL_INCAGI, 10], [SKILL.AL_DEMONBANE, 10], [SKILL.AL_ANGELUS, 10], [SKILL.AL_HOLYLIGHT, 1]],
  merchant: [[SKILL.MC_INCCARRY, 10], [SKILL.MC_DISCOUNT, 10], [SKILL.MC_OVERCHARGE, 10], [SKILL.MC_MAMMONITE, 10],
    // no handler yet: the step is skipped until the skill is built
    [39, 10]],
  thief: [[SKILL.TF_DOUBLE, 10], [SKILL.TF_MISS, 10], [SKILL.TF_POISON, 10],
    // no handler yet: the step is skipped until the skill is built
    [50, 10], [51, 10], [53, 1]]
}

const NAMES: Record<BuildPlanPresetId, { name: string; description: string }> = {
  swordman: { name: 'Melee (Swordman)', description: 'STR, VIT and AGI with enough DEX to hit; Bash, Sword Mastery and Recovery.' },
  mage: { name: 'Caster (Mage)', description: 'INT and DEX with some VIT; the bolts first, then Soul Strike, Fire Ball and Thunderstorm.' },
  archer: { name: 'Archer (Archer)', description: 'DEX and AGI with some VIT; Double Strafe and the Owl and Vulture skills.' },
  acolyte: { name: 'Support (Acolyte)', description: 'INT, VIT and DEX; Heal, Blessing and Increase AGI.' },
  merchant: { name: 'Hauler (Merchant)', description: 'STR, VIT and DEX; Enlarge Weight Limit, Discount, Overcharge and Mammonite.' },
  thief: { name: 'Fast hitter (Thief)', description: 'AGI, STR and DEX; Double Attack, Improve Dodge and Envenom.' }
}

export const buildPlanPresetIds: readonly BuildPlanPresetId[] = ['swordman', 'mage', 'archer', 'acolyte', 'merchant', 'thief']

function planOf(id: BuildPlanPresetId): BuildPlan {
  return {
    stats: STAT_STEPS[id].map(([stat, upTo]) => ({ stat, upTo })),
    skills: [...NOVICE_SKILLS, ...JOB_SKILLS[id]].map(([skillId, upTo]) => ({ skillId, upTo }))
  }
}

export const buildPlanPresets: Record<BuildPlanPresetId, { name: string; description: string; plan: BuildPlan }> = {
  swordman: { ...NAMES.swordman, plan: planOf('swordman') },
  mage: { ...NAMES.mage, plan: planOf('mage') },
  archer: { ...NAMES.archer, plan: planOf('archer') },
  acolyte: { ...NAMES.acolyte, plan: planOf('acolyte') },
  merchant: { ...NAMES.merchant, plan: planOf('merchant') },
  thief: { ...NAMES.thief, plan: planOf('thief') }
}

/** A copy of a preset's plan (the caller may keep or change it), or undefined for an id that is not a preset. */
export function buildPlanPreset(id: string): BuildPlan | undefined {
  if (!Object.hasOwn(buildPlanPresets, id)) return undefined
  const plan = buildPlanPresets[id as BuildPlanPresetId].plan
  return { stats: plan.stats.map((step) => ({ ...step })), skills: plan.skills.map((step) => ({ ...step })) }
}
