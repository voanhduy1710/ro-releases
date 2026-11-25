import type { Combatant } from '../state/types.ts'
import { registerStatus } from './registry.ts'

/**
 * The statuses of the homunculus skills (stage 6 Task 5), Pre-Renewal, by their names in `statuses.json`. `level`
 * is the skill level (`val1`). A homunculus fighter is not built from a character, so its statuses change its numbers
 * through `fighter` (as for a monster); the owner's go through `stats`. Urgent Escape's `Avoid` changes only the
 * walking speed (status.cpp:8163-8164) and is not registered (skills/skip-list.ts).
 */

/** Short limits of status.cpp (`SHRT_MAX`). */
const SHORT_MAX = 32_767

/**
 * Amistr Bulwark (`SC_DEFENCE`): val2 = 2 × level (status.cpp:11679-11686, Pre-Renewal). The owner gets VIT + val2
 * (status.cpp:6937-6938, players only); the homunculus gets hard DEF + val2 (status.cpp:7780-7781).
 */
registerStatus('Defence', {
  stats(status, stats) {
    stats.vit += 2 * status.level
  },
  fighter(status, fighter) {
    if (fighter.kind === 'homunculus') fighter.def += 2 * status.level
  }
})

/**
 * Blood Lust (`SC_BLOODLUST`): weapon attacks + (20 + 10 × level)% (val2, battle.cpp:4380-4381); a weapon hit that
 * does damage heals the user 20% of it (val4) at a chance of 9 × level % (val3, status.cpp:11687-11695;
 * battle.cpp:1980-1981, `rnd_chance(val3, 100)`).
 */
registerStatus('Bloodlust', {
  attackPercent(status) {
    return 20 + 10 * status.level
  },
  onAttackLanded(ctx, hit) {
    if (hit.kind !== 'weapon' || hit.amount <= 0) return
    if (ctx.step.rng.int(0, 99) >= 9 * ctx.status.level) return
    const self = ctx.self
    if (self.hp <= 0) return
    self.hp += Math.min(Math.trunc((hit.amount * 20) / 100), self.maxHp - self.hp)
  }
})

/**
 * Flitting (`SC_FLEET`): val2 = 30 × level off the attack speed and val3 = 5 + 5 × level % on weapon attacks
 * (status.cpp:11696-11699; battle.cpp:4382-4383). For a homunculus the reference passes its attack motion itself
 * through `status_calc_aspd_rate` (status.cpp:6381), so val2 comes off the motion in milliseconds, and its attack
 * delay is its motion (status.cpp:6387). Kept within the non-player limits of 100 to 8,000 ms (status.cpp:6385).
 */
registerStatus('Fleet', {
  attackPercent(status) {
    return 5 + 5 * status.level
  },
  fighter(status, fighter) {
    if (fighter.kind !== 'homunculus') return
    const motion = Math.min(Math.max(fighter.attackMotionMs - 30 * status.level, 100), 8_000)
    fighter.attackMotionMs = motion
    fighter.attackDelayMs = motion
  }
})

/** Accelerated Flight (`SC_SPEED`): flee + 10 + 10 × level (status.cpp:7647-7648). */
registerStatus('Speed', {
  fighter(status, fighter) {
    fighter.flee += 10 + 10 * status.level
  }
})

/**
 * Mental Charge (`SC_CHANGE`, Pre-Renewal): VIT + 30 × level and INT + 20 × level (val2, val3; status.cpp:11729-11732,
 * 6911-6912, 6972-6973). For a homunculus the defences follow the new VIT and INT as status_calc_bl_main works them
 * out from the change (DEF + VIT / 5, MDEF + INT / 5, soft DEF + VIT, soft MDEF + INT + VIT / 2;
 * status.cpp:6033-6079) and MATK is worked out again from INT (`homunculusMatk`, min = max). While it lasts
 * a non-player's base damage is its maximum MATK, with no base attack (battle.cpp:2526-2529). When it runs out by
 * itself, HP and SP are set to 10 (status.cpp:13773-13778).
 */
registerStatus('Change', {
  fighter(status, fighter) {
    if (fighter.kind !== 'homunculus') return
    const vit = 30 * status.level
    const int = 20 * status.level
    changeHomunculusStats(fighter, vit, int)
    fighter.atkMin = fighter.matkMax
    fighter.atkMax = fighter.matkMax
    fighter.baseAtk = 0
  },
  end(ctx, reason) {
    if (reason !== 'expired' || ctx.self.hp <= 0) return
    ctx.self.hp = Math.min(10, ctx.self.maxHp)
    ctx.self.sp = Math.min(10, ctx.self.maxSp)
  }
})

/**
 * A homunculus's MATK from INT, `int + (int / 5)²`. Its minimum equals its maximum: `hom_setting` 0x3D (conf/battle/
 * homunc.conf:20) includes HOMSET_SAME_MATK 0x20 (homunculus.hpp:169), which status.cpp:6259 and :6321 apply to BL_HOM.
 */
export function homunculusMatk(int: number): number {
  return int + Math.trunc(int / 5) * Math.trunc(int / 5)
}

/** A homunculus's VIT and INT raised, with what follows from them (status.cpp:6033-6079, 6255-6330, Pre-Renewal). */
function changeHomunculusStats(fighter: Combatant, vitAdd: number, intAdd: number): void {
  const before = fighter.stats
  const vit = before.vit + vitAdd
  const int = before.int + intAdd
  fighter.def += Math.trunc(vit / 5) - Math.trunc(before.vit / 5)
  fighter.def2 = Math.min(fighter.def2 + vitAdd, SHORT_MAX)
  fighter.mdef += Math.trunc(int / 5) - Math.trunc(before.int / 5)
  fighter.mdef2 = Math.min(fighter.mdef2 + intAdd + Math.trunc(vitAdd / 2), SHORT_MAX)
  // HOMSET_SAME_MATK (homunc.conf:20, status.cpp:6259, 6321): min MATK = max MATK
  fighter.matkMin = homunculusMatk(int)
  fighter.matkMax = homunculusMatk(int)
  fighter.stats = { ...before, vit, int }
}
