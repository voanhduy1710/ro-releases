import { registerStatus } from './registry.ts'

/**
 * The status of the mercenary skills that the player skills do not already have (stage 6 Task 6), Pre-Renewal, by
 * its name in `statuses.json`. A mercenary fighter is not built from a character, so its statuses change its numbers
 * through `fighter` (as for a monster).
 */

/** `SC_MERC_QUICKEN`'s val2 (status.cpp:11056-11058). */
const MERC_QUICKEN_RATE = 300

/**
 * Weapon Quicken (`MER_QUICKEN`, `SC_MERC_QUICKEN`): val2 = 300 (status.cpp:11056-11058), the largest of the quicken
 * family off the attack speed rate (status.cpp:8425-8427). A non-player's attack motion goes through the rate as
 * `amotion × rate / 1000`, and its attack delay with it, as Two-Hand Quicken's (statuses/jobs/knight.ts).
 */
/** MAX_ASPD_NOPC / AMOTION_DIVIDER_NOPC (status.hpp:55, :63): the shortest attack motion a non-player has. */
const MIN_NOPC_MOTION_MS = 100

registerStatus('Merc_Quicken', {
  start() {
    return [MERC_QUICKEN_RATE]
  },
  aspdRate(status) {
    return { quicken: status.vals?.[0] ?? MERC_QUICKEN_RATE }
  },
  fighter(status, self) {
    const rate = 1000 - (status.vals?.[0] ?? MERC_QUICKEN_RATE)
    // ref: status.cpp:6422-6430: amotion is capped at MAX_ASPD_NOPC / AMOTION_DIVIDER_NOPC (100 / 1, status.hpp:55,63)
    // and adelay at AMOTION_DIVIDER_NOPC × amotion at least.
    self.attackMotionMs = Math.max(MIN_NOPC_MOTION_MS, Math.trunc((self.attackMotionMs * rate) / 1000))
    self.attackDelayMs = Math.max(self.attackMotionMs, Math.trunc((self.attackDelayMs * rate) / 1000))
  }
})
