import type { Mob } from '@ro-idle/game-data'
import { emptyBonusSet } from '../equipment/bonus-set.ts'
import type { Combatant } from '../state/types.ts'

/** The reference stores these values in 16-bit fields and caps them there (SHRT_MAX). */
const SHORT_MAX = 32767

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Turns a monster from the data into a fighter, as the reference does when it spawns one (Pre-Renewal).
 * - `status_calc_misc` (status.cpp:2600, 2735-2751): hit = level + DEX, flee = level + AGI (both at least 1),
 *   def2 = VIT, mdef2 = INT + VIT/2, matk = INT + (INT/7)^2 to INT + (INT/5)^2.
 * - Critical and perfect dodge are 0: `enable_critical` (17) covers players and mercenaries, `enable_perfect_flee`
 *   (1) players only (status.cpp:2754-2766, battle.conf).
 * - Base attack is 0: `enable_baseatk` (0x9) is players and homunculi only (status.cpp:2424-2430).
 * - Weapon damage is the data's Attack and Attack2 as they are (mob.cpp:5104-5116, battle.cpp:2530-2538).
 * - The normal attack has no element set in the monster database, so it is Neutral (mob.cpp never sets `rhw.ele`).
 */
export function monsterCombatant(mob: Mob, instanceId: string): Combatant {
  const { str, agi, vit, int, dex, luk } = mob.stats
  return {
    kind: 'monster',
    id: instanceId,
    mobId: mob.id,
    level: mob.level,
    hp: mob.hp,
    sp: mob.sp,
    maxHp: mob.hp,
    maxSp: mob.sp,
    stats: { str, agi, vit, int, dex, luk },
    hit: clamp(mob.level + dex, 1, SHORT_MAX),
    flee: clamp(mob.level + agi, 1, SHORT_MAX),
    critical: 0,
    perfectDodge: 0,
    def: mob.defense,
    def2: clamp(vit, 0, SHORT_MAX),
    mdef: mob.magicDefense,
    mdef2: clamp(int + Math.trunc(vit / 2), 0, SHORT_MAX),
    // The reference lowers a minimum that is above the maximum to the maximum (battle.cpp:2537).
    atkMin: Math.min(mob.attackMin, mob.attackMax),
    atkMax: mob.attackMax,
    baseAtk: 0,
    matkMin: int + Math.trunc(int / 7) * Math.trunc(int / 7),
    matkMax: int + Math.trunc(int / 5) * Math.trunc(int / 5),
    weapon: { atk: mob.attackMax, level: 0, type: 'Fist', element: 'Neutral', refine: 0 },
    leftWeapon: null,
    element: mob.element,
    elementLevel: mob.elementLevel,
    race: mob.race,
    size: mob.size,
    monsterClass: mob.class,
    attackDelayMs: mob.attackDelay,
    attackMotionMs: mob.attackMotion,
    attackRangeCells: mob.attackRange,
    bonuses: emptyBonusSet(),
    statuses: {},
    attackersCount: 0
  }
}
