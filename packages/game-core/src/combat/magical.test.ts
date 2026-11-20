import type { AttackTrigger, Element } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import type { GameData } from '../data/game-data.ts'
import { loadTestData } from '../data/test-data.ts'
import { addBonus, emptyBonusSet } from '../equipment/bonus-set.ts'
import type { BonusSet, ResolvedBonusEffect } from '../equipment/bonus-set.ts'
import { createRng } from '../rng.ts'
import type { Rng } from '../rng.ts'
import type { Combatant } from '../state/types.ts'
import { magicalDamage } from './magical.ts'
import { monsterCombatant } from './monster.ts'
import type { SkillUse } from './skill-use.ts'

const data = loadTestData()

const ANUBIS = 1098 // Undead 2, Demihuman, Large, Normal; MDEF 31, MDEF2 82 + 10/2 = 87; MATK 203-338
const ORC_WARRIOR = 1023 // race group Orc
const RED_PLANT = 1078 // takes 1 from magic
const FIRE_BOLT = 19 // cast range 9: a ranged skill
const FIRE_PILLAR = 80 // flagged IgnoreDefense in the skill database

/** Every roll comes out at the lowest value asked for. */
const LOW: Rng = { next: () => 0, int: (min) => min, chance: () => false, state: () => 0 }
/** Every roll comes out at the highest value asked for. */
const HIGH: Rng = { next: () => 0.999, int: (_min, max) => max, chance: () => true, state: () => 0 }
const NO_ROLL: Rng = {
  next: () => { throw new Error('unexpected roll') },
  int: () => { throw new Error('unexpected roll') },
  chance: () => { throw new Error('unexpected roll') },
  state: () => 0
}

function monster(id: number, changes: Partial<Combatant> = {}): Combatant {
  const mob = data.mob(id)
  if (mob === undefined) throw new Error(`missing monster ${id}`)
  return { ...monsterCombatant(mob, 'm1'), ...changes }
}

function gear(...bonuses: ResolvedBonusEffect[]): BonusSet {
  const set = emptyBonusSet()
  for (const bonus of bonuses) addBonus(set, 'main', bonus)
  return set
}

/** A wizard with MATK 295-460; as a target: MDEF 20, MDEF2 50, Neutral 1, medium. */
function player(changes: Partial<Combatant> = {}): Combatant {
  return {
    kind: 'player', id: 'c1', mobId: null, level: 99, hp: 5000, sp: 900, maxHp: 5000, maxSp: 900,
    stats: { str: 1, agi: 1, vit: 30, int: 99, dex: 60, luk: 1 },
    hit: 159, flee: 100, critical: 10, perfectDodge: 11, def: 20, def2: 30, mdef: 20, mdef2: 50,
    atkMin: 0, atkMax: 0, baseAtk: 13, matkMin: 295, matkMax: 460,
    weapon: { atk: 0, level: 0, type: 'Fist', element: 'Neutral', refine: 0 }, leftWeapon: null,
    element: 'Neutral', elementLevel: 1, race: 'Demihuman', size: 'Medium', monsterClass: 'Normal',
    attackDelayMs: 1000, attackMotionMs: 500, attackRangeCells: 1,
    bonuses: emptyBonusSet(), statuses: {}, attackersCount: 0,
    ...changes
  }
}

function spell(element: Element, changes: Partial<SkillUse> = {}): SkillUse {
  return { skillId: FIRE_BOLT, level: 1, ratioPercent: 100, hits: 1, element, ...changes }
}

function range(attacker: Combatant, defender: Combatant, skill: SkillUse, source: GameData = data): [number, number] {
  return [magicalDamage(attacker, defender, skill, LOW, source), magicalDamage(attacker, defender, skill, HIGH, source)]
}

const MAGIC_ONLY: AttackTrigger = {
  melee: true, ranged: true, weapon: false, magic: true, misc: false, normalAttacks: true, skills: true
}
const WEAPON_ONLY: AttackTrigger = { ...MAGIC_ONLY, weapon: true, magic: false }

describe('magicalDamage: a player casting on a monster', () => {
  const anubis = monster(ANUBIS)

  it('rolls MATK, takes hard MDEF off as a percentage and soft MDEF2 flat', () => {
    // Neutral against Undead 2 is 100%. The roll is min + rnd() % (max - min): 295 to 459, never 460.
    // min: 295 x 100/100 = 295; 295 x (100 - 31)/100 = 203.55 -> 203; 203 - 87 = 116
    // max: 459 x 100/100 = 459; 459 x 69/100 = 316.71 -> 316; 316 - 87 = 229
    expect(range(player(), anubis, spell('Neutral'))).toEqual([116, 229])
  })

  it('stays inside that range with a real random source', () => {
    const rng = createRng(11)
    for (let i = 0; i < 200; i++) {
      const damage = magicalDamage(player(), anubis, spell('Neutral'), rng, data)
      expect(damage).toBeGreaterThanOrEqual(116)
      expect(damage).toBeLessThanOrEqual(229)
    }
  })

  it('does not roll when minimum and maximum MATK are the same', () => {
    // 300 x 69/100 = 207; 207 - 87 = 120
    expect(magicalDamage(player({ matkMin: 300, matkMax: 300 }), anubis, spell('Neutral'), NO_ROLL, data)).toBe(120)
  })

  it('applies the skill ratio before magic defence', () => {
    // min: 295 x 150/100 = 442.5 -> 442; 442 x 69/100 = 304.98 -> 304; 304 - 87 = 217
    //      (defence first would give 116 x 150/100 = 174)
    // max: 459 x 150/100 = 688.5 -> 688; 688 x 69/100 = 474.72 -> 474; 474 - 87 = 387
    expect(range(player(), anubis, spell('Neutral', { ratioPercent: 150 }))).toEqual([217, 387])
  })

  it('uses the element table after magic defence: Fire against Undead 2 is 150%', () => {
    expect(data.elementModifier('Fire', 'Undead', 2)).toBe(150)
    // min: 116 x 150/100 = 174; max: 229 x 150/100 = 343.5 -> 343
    expect(range(player(), anubis, spell('Fire'))).toEqual([174, 343])
  })

  it('multiplies by the hit count at the end', () => {
    // 116 x 3 = 348; 229 x 3 = 687
    expect(range(player(), anubis, spell('Neutral', { hits: 3 }))).toEqual([348, 687])
    // Fire: 174 x 3 = 522; 343 x 3 = 1029 (not 229 x 3 x 150/100 = 1030)
    expect(range(player(), anubis, spell('Fire', { hits: 3 }))).toEqual([522, 1029])
  })

  it('splits and rejoins the damage for a negative hit count (one hit shown as several)', () => {
    // 116 / 10 = 11.6 -> 11; 11 x 10 = 110.  229 / 10 = 22.9 -> 22; 22 x 10 = 220
    expect(range(player(), anubis, spell('Neutral', { hits: -10 }))).toEqual([110, 220])
  })

  it('skips magic defence with an ignore-MDEF bonus for the race', () => {
    const piercing = player({ bonuses: gear({ kind: 'ignoreMdefVsRace', race: 'Demihuman' }) })
    // No reduction at all: 295 and 459.
    expect(range(piercing, anubis, spell('Neutral'))).toEqual([295, 459])
    const wrongRace = player({ bonuses: gear({ kind: 'ignoreMdefVsRace', race: 'Demon' }) })
    expect(range(wrongRace, anubis, spell('Neutral'))).toEqual([116, 229])
  })

  it('lowers hard MDEF by the ignored percentage, race and class added together', () => {
    const half = player({ bonuses: gear({ kind: 'ignoreMdefPercentVsRace', race: 'Demihuman', percent: 50 }) })
    // MDEF 31 - 31 x 50/100 (15.5 -> 15) = 16.  295 x 84/100 = 247.8 -> 247; 247 - 87 = 160
    expect(magicalDamage(half, anubis, spell('Neutral'), LOW, data)).toBe(160)
    const both = player({
      bonuses: gear(
        { kind: 'ignoreMdefPercentVsRace', race: 'Demihuman', percent: 50 },
        { kind: 'ignoreMdefPercentVsClass', class: 'Normal', percent: 30 }
      )
    })
    // 80%: MDEF 31 - 31 x 80/100 (24.8 -> 24) = 7.  295 x 93/100 = 274.35 -> 274; 274 - 87 = 187
    expect(magicalDamage(both, anubis, spell('Neutral'), LOW, data)).toBe(187)
    const over = player({
      bonuses: gear(
        { kind: 'ignoreMdefPercentVsRace', race: 'All', percent: 90 },
        { kind: 'ignoreMdefPercentVsClass', class: 'All', percent: 90 }
      )
    })
    // Capped at 100%: MDEF 0, the soft part still counts. 295 - 87 = 208
    expect(magicalDamage(over, anubis, spell('Neutral'), LOW, data)).toBe(208)
  })

  it('skips magic defence for a skill flagged IgnoreDefense', () => {
    expect(data.skill(FIRE_PILLAR)?.damageFlags).toContain('IgnoreDefense')
    // 295 x 150/100 (Fire against Undead 2) = 442.5 -> 442
    expect(magicalDamage(player(), anubis, spell('Fire', { skillId: FIRE_PILLAR }), LOW, data)).toBe(442)
  })

  it('adds magic damage against a race after the element', () => {
    const mage = player({ bonuses: gear({ kind: 'magicDamageVsRace', race: 'Demihuman', percent: 20 }) })
    // Rate 1000 x 120/100 = 1200. The part added is cut: 116 x (1000 - 1200)/1000 = -23.2 -> -23; 116 + 23 = 139
    // max: 229 x -200/1000 = -45.8 -> -45; 229 + 45 = 274
    expect(range(mage, anubis, spell('Neutral'))).toEqual([139, 274])
    // Fire: 174 x -200/1000 = -34.8 -> -34; 174 + 34 = 208
    expect(magicalDamage(mage, anubis, spell('Fire'), LOW, data)).toBe(208)
  })

  it('multiplies the gear bonuses into one rate, cutting after each', () => {
    const mage = player({
      bonuses: gear(
        { kind: 'magicDamageVsRace', race: 'Demihuman', percent: 20 },
        { kind: 'magicDamageVsElement', element: 'Undead', percent: 10 },
        { kind: 'magicElementDamagePercent', element: 'Fire', percent: 5 },
        { kind: 'magicDamageVsSize', size: 'Large', percent: 10 },
        { kind: 'magicDamageVsClass', class: 'Normal', percent: 3 }
      )
    })
    // 1000 x 120/100 = 1200; x 110/100 = 1320; x 105/100 = 1386; x 110/100 = 1524.6 -> 1524;
    // x 103/100 = 1569.72 -> 1569.  174 x (1000 - 1569)/1000 = -99.006 -> -99; 174 + 99 = 273
    expect(magicalDamage(mage, anubis, spell('Fire'), LOW, data)).toBe(273)
    // A Neutral spell does not get the Fire bonus: 1320 x 110/100 = 1452; x 103/100 = 1495.56 -> 1495.
    // 116 x -495/1000 = -57.42 -> -57; 116 + 57 = 173
    expect(magicalDamage(mage, anubis, spell('Neutral'), LOW, data)).toBe(173)
  })

  it('adds the gear bonus for the skill before magic defence', () => {
    const mage = player({ bonuses: gear({ kind: 'skillDamagePercent', skillId: FIRE_BOLT, percent: 10 }) })
    // 295 + 295 x 10/100 (29.5 -> 29) = 324; 324 x 69/100 = 223.56 -> 223; 223 - 87 = 136
    expect(magicalDamage(mage, anubis, spell('Neutral'), LOW, data)).toBe(136)
    expect(magicalDamage(mage, anubis, spell('Neutral', { skillId: FIRE_PILLAR }), LOW, data)).toBe(295)
  })

  it('does nothing when the element modifier is 0', () => {
    expect(data.elementModifier('Undead', 'Undead', 2)).toBe(0)
    expect(range(player(), anubis, spell('Undead', { hits: 3 }))).toEqual([0, 0])
  })

  it('does nothing when the element modifier is negative: the target is not healed', () => {
    // attribute_recover: no turns a negative modifier into 0.
    expect(data.elementModifier('Poison', 'Undead', 2)).toBe(-50)
    expect(range(player(), anubis, spell('Poison', { hits: 3 }))).toEqual([0, 0])
    const booster = player({ bonuses: gear({ kind: 'magicDamageVsRace', race: 'All', percent: 50 }) })
    expect(range(booster, anubis, spell('Poison'))).toEqual([0, 0])
  })

  it('does at least 1 per hit before the element, so a resisted weak spell does 0', () => {
    const weak = player({ matkMin: 10, matkMax: 10 })
    // 10 x 69/100 = 6.9 -> 6; 6 - 87 = -81 -> 1.  Neutral 100%: 1; three hits: 3
    expect(magicalDamage(weak, anubis, spell('Neutral', { hits: 3 }), NO_ROLL, data)).toBe(3)
    // Fire 150%: 1 x 150/100 = 1.5 -> 1
    expect(magicalDamage(weak, anubis, spell('Fire'), NO_ROLL, data)).toBe(1)
    // Against a Neutral 1 target Ghost is 25%: 1 x 25/100 -> 0
    const neutral = monster(ANUBIS, { element: 'Neutral', elementLevel: 1 })
    expect(data.elementModifier('Ghost', 'Neutral', 1)).toBe(25)
    expect(magicalDamage(weak, neutral, spell('Ghost', { hits: 3 }), NO_ROLL, data)).toBe(0)
  })

  it('does 1 per hit to a monster that ignores magic', () => {
    const plant = monster(RED_PLANT)
    expect(magicalDamage(player(), plant, spell('Fire'), NO_ROLL, data)).toBe(1)
    expect(magicalDamage(player(), plant, spell('Fire', { hits: 3 }), NO_ROLL, data)).toBe(3)
    // A single hit shown as ten: 1 / 10 -> 0
    expect(magicalDamage(player(), plant, spell('Fire', { hits: -10 }), NO_ROLL, data)).toBe(0)
  })

  it("applies a monster's damage-taken rate last, never below 1", () => {
    const tough = (percent: number): GameData => ({
      ...data,
      mob: (id) => {
        const mob = data.mob(id)
        return mob === undefined ? undefined : { ...mob, damageTaken: percent }
      }
    })
    // 116 x 10/100 = 11.6 -> 11
    expect(magicalDamage(player(), anubis, spell('Neutral'), LOW, tough(10))).toBe(11)
    const weak = player({ matkMin: 10, matkMax: 10 })
    expect(magicalDamage(weak, anubis, spell('Neutral'), LOW, tough(10))).toBe(1)
  })

  it('leaves the element table out for a skill flagged IgnoreElement', () => {
    const flagged: GameData = {
      ...data,
      skill: (id) => {
        const skill = data.skill(id)
        return skill === undefined ? undefined : { ...skill, damageFlags: ['IgnoreElement'] }
      }
    }
    expect(magicalDamage(player(), anubis, spell('Undead'), LOW, flagged)).toBe(116)
  })

  it("ignores gear reductions a monster cannot have and the caster's own reductions", () => {
    const mage = player({ bonuses: gear({ kind: 'magicDamageReduction', percent: 50 }) })
    expect(magicalDamage(mage, anubis, spell('Neutral'), LOW, data)).toBe(116)
  })
})

describe('magicalDamage: a monster casting on a player', () => {
  const anubis = monster(ANUBIS)
  // MATK 203 to 338, so 203 to 337 is rolled. Target MDEF 20, MDEF2 50, Neutral 1.
  // min: 203 x 80/100 = 162.4 -> 162; 162 - 50 = 112.  max: 337 x 80/100 = 269.6 -> 269; 269 - 50 = 219

  it('uses the same roll and magic defence', () => {
    expect(range(anubis, player(), spell('Neutral'))).toEqual([112, 219])
  })

  it('takes off what the target gear reduces, as one rate', () => {
    const target = player({
      bonuses: gear(
        { kind: 'damageReductionFromElement', element: 'Neutral', percent: 20 },
        { kind: 'damageReductionFromSize', size: 'Large', percent: 10 },
        { kind: 'damageReductionFromRace', race: 'Demihuman', percent: 30 },
        { kind: 'damageReductionFromClass', class: 'Normal', percent: 5 },
        { kind: 'meleeDamageReduction', percent: 10 },
        { kind: 'rangedDamageReduction', percent: 50 },
        { kind: 'magicDamageReduction', percent: 5 }
      )
    })
    // 1000 x 80/100 = 800; x 90/100 = 720; x 70/100 = 504; x 95/100 = 478.8 -> 478;
    // Anubis stands 1 cell away, so the melee reduction counts and the ranged one does not:
    // x 90/100 = 430.2 -> 430; x 95/100 = 408.5 -> 408.
    // 112 x (1000 - 408)/1000 = 66.304 -> 66; 112 - 66 = 46
    expect(magicalDamage(anubis, target, spell('Neutral'), LOW, data)).toBe(46)
    // From 5 cells away the ranged reduction counts instead: 478 x 50/100 = 239; x 95/100 = 227.05 -> 227.
    // 112 x 773/1000 = 86.576 -> 86; 112 - 86 = 26
    const archer = monster(ANUBIS, { attackRangeCells: 5 })
    expect(magicalDamage(archer, target, spell('Neutral'), LOW, data)).toBe(26)
  })

  it('reduces by race alone', () => {
    const target = player({ bonuses: gear({ kind: 'damageReductionFromRace', race: 'Demihuman', percent: 30 }) })
    // 112 x 300/1000 = 33.6 -> 33; 112 - 33 = 79.  219 x 300/1000 = 65.7 -> 65; 219 - 65 = 154
    expect(range(anubis, target, spell('Neutral'))).toEqual([79, 154])
  })

  it("counts a monster's spell as a physical attack for reductions limited to some attacks", () => {
    // cardfix_monster_physical: yes
    const againstMagic = player({
      bonuses: gear({ kind: 'damageReductionFromElement', element: 'Neutral', percent: 20, trigger: MAGIC_ONLY })
    })
    expect(magicalDamage(anubis, againstMagic, spell('Neutral'), LOW, data)).toBe(112)
    const againstWeapons = player({
      bonuses: gear({ kind: 'damageReductionFromElement', element: 'Neutral', percent: 20, trigger: WEAPON_ONLY })
    })
    // 112 x 200/1000 = 22.4 -> 22; 112 - 22 = 90
    expect(magicalDamage(anubis, againstWeapons, spell('Neutral'), LOW, data)).toBe(90)
  })

  it("reduces by the monster's race group", () => {
    const orc = monster(ORC_WARRIOR, { matkMin: 203, matkMax: 338 })
    const target = player({ bonuses: gear({ kind: 'damageReductionFromRaceGroup', raceGroup: 'Orc', percent: 25 }) })
    // 112 x 250/1000 = 28; 112 - 28 = 84
    expect(magicalDamage(orc, target, spell('Neutral'), LOW, data)).toBe(84)
    expect(magicalDamage(anubis, target, spell('Neutral'), LOW, data)).toBe(112)
  })

  it('takes the reduction against this skill off before magic defence', () => {
    const target = player({ bonuses: gear({ kind: 'damageReductionFromSkill', skillId: FIRE_BOLT, percent: 50 }) })
    // 203 - 203 x 50/100 (101.5 -> 101) = 102; 102 x 80/100 = 81.6 -> 81; 81 - 50 = 31
    expect(magicalDamage(anubis, target, spell('Neutral'), LOW, data)).toBe(31)
  })

  it('takes magic immunity off last, after the hit count', () => {
    const partly = player({ bonuses: gear({ kind: 'magicImmunityPercent', percent: 40 }) })
    // 112 x 3 = 336; 336 x 40/100 = 134.4 -> 134; 336 - 134 = 202 (per hit it would be 3 x 68 = 204)
    expect(magicalDamage(anubis, partly, spell('Neutral', { hits: 3 }), LOW, data)).toBe(202)
    const immune = player({ bonuses: gear({ kind: 'magicImmunityPercent', percent: 100 }) })
    expect(range(anubis, immune, spell('Neutral'))).toEqual([0, 0])
  })

  it("uses the target's element: Fire against a Water 1 armour is 50%", () => {
    expect(data.elementModifier('Fire', 'Water', 1)).toBe(50)
    // 112 x 50/100 = 56; 219 x 50/100 = 109.5 -> 109
    expect(range(anubis, player({ element: 'Water' }), spell('Fire'))).toEqual([56, 109])
  })

  it('gives the monster no gear bonuses', () => {
    const geared = monster(ANUBIS, { bonuses: gear({ kind: 'magicDamageVsRace', race: 'All', percent: 50 }) })
    expect(magicalDamage(geared, player(), spell('Neutral'), LOW, data)).toBe(112)
  })
})

describe('magicalDamage: a player casting on a player', () => {
  it('counts as a ranged magic attack for limited reductions (Fire Bolt has a cast range of 9)', () => {
    const target = player({
      id: 'c2',
      bonuses: gear(
        { kind: 'damageReductionFromElement', element: 'Neutral', percent: 20, trigger: MAGIC_ONLY },
        { kind: 'damageReductionFromRace', race: 'Demihuman', percent: 10, trigger: WEAPON_ONLY },
        { kind: 'meleeDamageReduction', percent: 50 },
        { kind: 'rangedDamageReduction', percent: 10 }
      )
    })
    // 295 x 80/100 = 236; 236 - 50 = 186.  Rate: 1000 x 80/100 = 800; ranged x 90/100 = 720.
    // 186 x 280/1000 = 52.08 -> 52; 186 - 52 = 134
    expect(magicalDamage(player(), target, spell('Neutral'), LOW, data)).toBe(134)
  })
})

describe('magicalDamage: inputs', () => {
  it('changes neither fighter nor the skill', () => {
    const attacker = player({ bonuses: gear({ kind: 'magicDamageVsRace', race: 'Demihuman', percent: 20 }) })
    const defender = monster(ANUBIS)
    const skill = spell('Fire', { hits: 3 })
    const before = structuredClone({ attacker, defender, skill })
    magicalDamage(attacker, defender, skill, createRng(3), data)
    expect({ attacker, defender, skill }).toEqual(before)
  })

  it('gives the same damage for the same seed', () => {
    const cast = (seed: number) => magicalDamage(player(), monster(ANUBIS), spell('Fire'), createRng(seed), data)
    expect(cast(42)).toBe(cast(42))
  })
})
