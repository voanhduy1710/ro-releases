import type { Job, WeaponType } from '@ro-idle/game-data'

/**
 * Attack speed of a player, Pre-Renewal (reference/src/map/status.cpp:2400-2415, 4615-4637, 6390-6417).
 *
 * The reference works in "attack motion" (`amotion`): milliseconds one swing takes. The job table
 * (`Job.baseAttackDelay`) holds it per weapon type. The time between two normal attacks (`adelay`) is always twice
 * the motion for players (status.hpp:61 `AMOTION_DIVIDER_PC`), and the status window shows
 * `(2000 - amotion) / 10`: motion 500 is one attack per second and reads ASPD 150.
 */

/** `max_aspd` in conf/battle/player.conf:80. */
export const MAX_ASPD = 190
/** Motion the status window shows as ASPD 0 (status.hpp:65 `AMOTION_ZERO_ASPD`); also a job's motion for a weapon it has no entry for (pc.cpp:13948). */
const ZERO_ASPD_MOTION = 2000
/** Fastest motion: battle.cpp:8965 turns `max_aspd` 190 into (2000 - 190 x 10) x 2 = 200, halved at status.cpp:4620. */
const FASTEST_MOTION = ZERO_ASPD_MOTION - MAX_ASPD * 10
/** Slowest motion: `MIN_ASPD` 8000 halved (status.hpp:44, status.cpp:4620). */
const SLOWEST_MOTION = 4000
const SHORT_MAX = 32767

export type AttackSpeedInput = {
  /** The job's table; undefined for a job the data does not know. */
  delays: Job['baseAttackDelay'] | undefined
  /** The weapon type the character counts as holding (`Hands.statusType`). */
  weaponType: WeaponType
  /** Both types when dual wielding, else null. */
  dual: readonly [WeaponType, WeaponType] | null
  agi: number
  dex: number
  /** Flat ASPD points from gear (`aspd` bonus): each point is 10 ms of motion. */
  aspdPoints: number
  /** Change to the rate from gear and passive skills, out of 1000; negative is faster. */
  rateChange: number
  freeCastLevel?:number
}

export type AttackSpeed = {
  /** How long one swing takes. */
  attackMotionMs: number
  /** Time between two normal attacks. */
  attackDelayMs: number
  /** The number the status window shows. */
  aspd: number
}

export function attackSpeed(input: AttackSpeedInput): AttackSpeed {
  const motionOf = (type: WeaponType): number => input.delays?.[type] ?? ZERO_ASPD_MOTION

  // status_base_amotion_pc (status.cpp:2405-2414).
  let motion =
    input.delays === undefined
      ? ZERO_ASPD_MOTION
      : input.dual === null
        ? motionOf(input.weaponType)
        : Math.trunc(((motionOf(input.dual[0]) + motionOf(input.dual[1])) * 7) / 10)
  if (input.delays !== undefined) {
    motion -= Math.trunc((motion * (4 * input.agi + input.dex)) / 1000)
    motion -= 10 * input.aspdPoints // pc.cpp:3972-3974
  }

  // All percentage changes are added into one rate first, then applied once (status.cpp:4612, 6393-6396).
  const rate = Math.min(Math.max(1000 + input.rateChange, 0), SHORT_MAX)
  motion = Math.trunc((motion * rate) / 1000)
  // reference/src/map/status.cpp:6398-6403, Pre-Renewal: absolute ASPD while Free Cast is casting.
  if((input.freeCastLevel ?? 0)>0)motion+=Math.trunc((2000-motion)*(55-5*((input.freeCastLevel ?? 0)+1))/100)

  // status_calc_fix_aspd keeps it at 1 or more, then the player limits apply (status.cpp:8379, 6415).
  motion = Math.min(Math.max(motion, 1, FASTEST_MOTION), SLOWEST_MOTION)

  return {
    attackMotionMs: motion,
    attackDelayMs: 2 * motion, // status.cpp:6417
    aspd: Math.trunc((ZERO_ASPD_MOTION - motion) / 10)
  }
}
