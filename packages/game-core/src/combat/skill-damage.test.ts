import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { SKILL } from '../skills/ids.ts'
import type { Combatant, CombatantWeapon } from '../state/types.ts'
import { STATUS } from '../statuses/buffs.ts'
import { hitChance } from './hit.ts'
import { magicalDamage } from './magical.ts'
import { physicalDamage, resolveNormalAttack } from './physical.ts'
import type { SkillUse } from './skill-use.ts'
import { highRolls, lowRolls, monsterFighter, playerFighter } from './test-kit.ts'

const data = loadTestData()

const SWORD: CombatantWeapon = { atk: 100, level: 1, type: '1hSword', element: 'Neutral', refine: 0 }
const DAGGER: CombatantWeapon = { ...SWORD, type: 'Dagger' }
const TWO_HANDED: CombatantWeapon = { ...SWORD, type: '2hSword' }
const DEX_50 = { str: 1, agi: 1, vit: 1, int: 1, dex: 50, luk: 1 }
const NO_CRIT = { critical: false }
const LASTING = { endsAtMs: 60_000, level: 10 }

/** Stage 2's attacker: weapon attack 100, weapon level 1, DEX 50, base attack 60. A plain hit does 72 … 109. */
function swordsman(changes: Partial<Combatant> = {}): Combatant {
  return playerFighter({ stats: DEX_50, baseAtk: 60, weapon: SWORD, atkMax: 100, hit: 999, level: 50, ...changes })
}

/** Stage 2's target: medium, hard defence 25, soft defence exactly 10. */
function target(changes: Partial<Combatant> = {}): Combatant {
  return monsterFighter({ def: 25, def2: 10, size: 'Medium', ...changes })
}

const skill = (skillId: number, level: number, ratioPercent: number, more: Partial<SkillUse> = {}): SkillUse => ({
  skillId,
  level,
  ratioPercent,
  hits: 1,
  element: 'Neutral',
  ...more
})

function range(attacker: Combatant, defender: Combatant, use?: SkillUse): [number, number] {
  const opts = use === undefined ? NO_CRIT : { critical: false, skill: use }
  return [physicalDamage(attacker, defender, opts, lowRolls, data), physicalDamage(attacker, defender, opts, highRolls, data)]
}

describe('weapon skills: ratio and hit count', () => {
  it('Bash level 10 does 400% before defence', () => {
    // base 110 … 159 (roll 50 … 99, + 60);  × 400 / 100 = 440 … 636
    // defence: 440 × 75 / 100 = 330, − 10 = 320;   636 × 75 / 100 = 477, − 10 = 467
    expect(range(swordsman(), target(), skill(SKILL.SM_BASH, 10, 400))).toEqual([320, 467])
  })

  it('Double Strafe level 10 is two hits of 190%', () => {
    // 110 × 190 / 100 = 209, × 75 / 100 = 156 (156.75), − 10 = 146, × 2 hits = 292
    // 159 × 190 / 100 = 302 (302.1), × 75 / 100 = 226 (226.5), − 10 = 216, × 2 = 432
    expect(range(swordsman(), target(), skill(SKILL.AC_DOUBLE, 10, 190, { hits: 2 }))).toEqual([292, 432])
  })

  it('Mammonite level 10 does 600%', () => {
    // 110 × 6 = 660, × 75 / 100 = 495, − 10 = 485
    expect(range(swordsman(), target(), skill(SKILL.MC_MAMMONITE, 10, 600))[0]).toBe(485)
  })

  it('Envenom adds 15 per level after the element table, even on a miss', () => {
    const envenom = skill(SKILL.TF_POISON, 10, 100, { element: 'Poison', flatBonus: 150 })
    // Poison on Neutral is 100%: 72 + 150 = 222 … 109 + 150 = 259
    expect(range(swordsman(), target(), envenom)).toEqual([222, 259])
    // Missed: only the flat part, and nothing is rolled for it.
    const missed = { critical: false, skill: envenom, missed: true }
    expect(physicalDamage(swordsman(), target(), missed, lowRolls, data)).toBe(150)
    // Poison on Undead level 1 is −25%, which counts as nothing, also for the flat part.
    expect(physicalDamage(swordsman(), target({ element: 'Undead' }), missed, lowRolls, data)).toBe(0)
  })
})

describe('masteries', () => {
  it('Sword Mastery adds 4 per level with a one-handed sword or a dagger, after defence', () => {
    const trained = { skills: { [SKILL.SM_SWORD]: 10 } }
    // 72 + 40 … 109 + 40
    expect(range(swordsman(trained), target())).toEqual([112, 149])
    // Bash multiplies the roll, not the mastery: 320 + 40 … 467 + 40
    expect(range(swordsman(trained), target(), skill(SKILL.SM_BASH, 10, 400))).toEqual([360, 507])
    // A dagger on a medium target does 62 … 90 (stage 2); the mastery counts for it too.
    expect(range(swordsman({ ...trained, weapon: DAGGER }), target())).toEqual([102, 130])
    // Not with a two-handed sword (75% on a medium target, like the dagger: 62 … 90); that needs the other mastery.
    expect(range(swordsman({ ...trained, weapon: TWO_HANDED }), target())).toEqual([62, 90])
    expect(range(swordsman({ skills: { [SKILL.SM_TWOHAND]: 10 }, weapon: TWO_HANDED }), target())).toEqual([102, 130])
  })

  it('Demon Bane adds level × (base level / 20 + 3) against the Undead element and the Demon race', () => {
    const acolyte = swordsman({ skills: { [SKILL.AL_DEMONBANE]: 10 }, level: 50 })
    // 10 × (50 / 20 + 3) = 55
    expect(range(acolyte, target({ element: 'Undead' }))).toEqual([127, 164])
    expect(range(acolyte, target({ race: 'Demon' }))).toEqual([127, 164])
    expect(range(acolyte, target())).toEqual([72, 109])
    // Base level 47, skill level 3: 3 × (2.35 + 3) = 16.05, cut to 16
    expect(range(swordsman({ skills: { [SKILL.AL_DEMONBANE]: 3 }, level: 47 }), target({ race: 'Demon' }))[0]).toBe(88)
  })

  it('Divine Protection adds to soft defence against Undead and Demon monsters', () => {
    // The monster hits for exactly 100; the player has no defence of its own (soft defence 1 rolls to 0).
    const zombie = monsterFighter({ atkMin: 100, atkMax: 100, element: 'Undead', hit: 999 })
    const acolyte = playerFighter({ level: 50, skills: { [SKILL.AL_DP]: 10 } })
    expect(physicalDamage(zombie, playerFighter({ level: 50 }), NO_CRIT, lowRolls, data)).toBe(100)
    // (50 / 25 + 3) × 10 + 0.5 = 50.5, cut to 50
    expect(physicalDamage(zombie, acolyte, NO_CRIT, lowRolls, data)).toBe(50)
    expect(physicalDamage({ ...zombie, element: 'Neutral', race: 'Demon' }, acolyte, NO_CRIT, lowRolls, data)).toBe(50)
    expect(physicalDamage({ ...zombie, element: 'Neutral' }, acolyte, NO_CRIT, lowRolls, data)).toBe(100)
  })
})

describe('Double Attack', () => {
  const thief = swordsman({ weapon: DAGGER, skills: { [SKILL.TF_DOUBLE]: 10 }, critical: 5000 })

  it('doubles a dagger attack with 5% per level, and such a hit is never a critical', () => {
    // lowRolls rolls 0 for the 50% chance: a double attack. Dagger on medium: 62 per hit (stage 2), two hits.
    expect(resolveNormalAttack(thief, target(), lowRolls, data)).toEqual({ outcome: 'hit', damage: 124, hits: 2, leftHandDamage: 0 })
    // highRolls rolls 99: no double attack, so the certain critical happens instead (the full 100 of the weapon).
    expect(resolveNormalAttack(thief, target(), highRolls, data)).toMatchObject({ outcome: 'critical', hits: 1 })
  })

  it('does nothing without a dagger', () => {
    expect(resolveNormalAttack({ ...thief, weapon: SWORD, critical: 0 }, target(), lowRolls, data).hits).toBe(1)
  })
})

describe('hit chance of skills', () => {
  const attacker = playerFighter({ hit: 50 })
  const dodger = monsterFighter({ flee: 60 })

  it('a skill adds a percentage of the chance itself, a double attack plain points', () => {
    expect(hitChance(attacker, dodger)).toBe(70)
    // Bash level 5: 70 + 70 × 25 / 100 = 87 (87.5)
    expect(hitChance(attacker, dodger, { percent: 25 })).toBe(87)
    // Bash level 10: 70 + 35 = 105, held at 100
    expect(hitChance(attacker, dodger, { percent: 50 })).toBe(100)
    expect(hitChance(attacker, dodger, { points: 10 })).toBe(80)
  })
})

describe('statuses in weapon damage', () => {
  it('Magnum Break adds a fifth of a plain attack as Fire', () => {
    const burning = swordsman({ statuses: { [STATUS.weaponElement]: LASTING } })
    // 72 + 72 × 20 / 100 = 72 + 14 (14.4);   109 + 21 (21.8)
    expect(range(burning, target())).toEqual([86, 130])
    // Against Water level 1 Fire does 50%: 72 → 36, a fifth is 7; the Neutral blow itself stays 72.
    expect(range(burning, target({ element: 'Water' }))[0]).toBe(79)
    // Against Earth level 1 Fire does 150%: 72 → 108, a fifth is 21 (21.6).
    expect(range(burning, target({ element: 'Earth' }))[0]).toBe(93)
    // With a skill the bonus is still a fifth of a plain attack, not of the skill: Bash 320 + 14.
    expect(range(burning, target(), skill(SKILL.SM_BASH, 10, 400))[0]).toBe(334)
  })

  it('a provoked monster hits harder', () => {
    const calm = monsterFighter({ atkMin: 100, atkMax: 100, hit: 999 })
    const provoked = { ...calm, statuses: { [STATUS.provoke]: LASTING } }
    expect(physicalDamage(calm, playerFighter(), NO_CRIT, lowRolls, data)).toBe(100)
    // Level 10: + (2 + 3 × 10)% = 132
    expect(physicalDamage(provoked, playerFighter(), NO_CRIT, lowRolls, data)).toBe(132)
  })
})

describe('magic skills with their own rules', () => {
  const mage = playerFighter({ matkMin: 100, matkMax: 100 })

  it('Napalm Beat divides the roll by the number of targets before the ratio', () => {
    const napalm = (splitAmong: number): SkillUse => skill(SKILL.MG_NAPALMBEAT, 10, 170, { element: 'Ghost', splitAmong })
    const water = monsterFighter({ element: 'Water' })
    // Ghost on Water level 1 is 100%. One target: 100 × 170 / 100 = 170. Three: 100 / 3 = 33, × 170 / 100 = 56 (56.1).
    expect(magicalDamage(mage, water, napalm(1), lowRolls, data)).toBe(170)
    expect(magicalDamage(mage, water, napalm(3), lowRolls, data)).toBe(56)
    // Ghost on Neutral level 1 is 25%: 170 × 25 / 100 = 42 (42.5)
    expect(magicalDamage(mage, monsterFighter(), napalm(1), lowRolls, data)).toBe(42)
  })

  it('Heal against Undead does its own number as Holy magic that ignores magic defence', () => {
    const heal = skill(SKILL.AL_HEAL, 10, 100, { element: 'Holy', fixedDamage: 420 })
    // Holy on Undead level 1 is 150%: 420 × 150 / 100 = 630, whatever the magic defence.
    expect(magicalDamage(mage, monsterFighter({ element: 'Undead', mdef: 50, mdef2: 40 }), heal, lowRolls, data)).toBe(630)
  })

  it('a bolt is one roll per cast, multiplied by its hits', () => {
    // Fire Bolt level 5 on Earth level 1: 100 × 150 / 100 = 150 a hit, 5 hits.
    const bolt = skill(SKILL.MG_FIREBOLT, 5, 100, { element: 'Fire', hits: 5 })
    expect(magicalDamage(mage, monsterFighter({ element: 'Earth' }), bolt, lowRolls, data)).toBe(750)
  })
})
