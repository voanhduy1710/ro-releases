import { registerStatus } from './registry.ts'
import {protectionStarted,protectionEnded} from './devotion.ts'

/**
 * The timed buffs of the first jobs. Each is registered under its name in `statuses.json` (the `status` field of
 * the skill that gives it). The numbers are the reference's, Pre-Renewal; `level` is the skill level (`val1`).
 *
 * The order matters for stats: the reference works out a stat by going through the statuses in a fixed order, and
 * Improve Concentration's percentage is taken before Increase AGI and Blessing are added
 * (status.cpp:6836-6845 for AGI, 7048-7062 for DEX).
 */

/** Statuses the fight rules ask for by name. */
export const STATUS = {
  concentrate: 'Concentrate',
  increaseAgi: 'IncreaseAgi',
  blessing: 'Blessing',
  angelus: 'Angelus',
  endure: 'Endure',
  provoke: 'Provoke',
  /** Magnum Break's fire bonus on the user's own attacks. */
  weaponElement: 'Watk_Element'
} as const

/** Hits a monster may land before Endure ends (status.cpp:10857, 1583-1589). */
export const ENDURE_HITS = 7

/**
 * Improve Concentration: AGI and DEX + (2 + level)% of the stat without the part cards give
 * (status.cpp:11577-11582, 6836-6837, 7048-7049).
 */
registerStatus(STATUS.concentrate, {
  stats(status, stats, fromCards) {
    const percent = 2 + status.level
    stats.agi += Math.trunc(((stats.agi - fromCards('agi')) * percent) / 100)
    stats.dex += Math.trunc(((stats.dex - fromCards('dex')) * percent) / 100)
  }
})

/** Increase AGI: AGI + 2 + level (status.cpp:10854, 6844-6845). Its walking speed has no place in a fight here. */
registerStatus(STATUS.increaseAgi, {
  stats(status, stats) {
    stats.agi += 2 + status.level
  }
})

/** Blessing on a player: STR, INT and DEX + level (status.cpp:11567-11571, 6777-6779, 6978-6980, 7060-7062). */
registerStatus(STATUS.blessing, {
  stats(status, stats) {
    stats.str += status.level
    stats.int += status.level
    stats.dex += status.level
  }
})

/** Angelus: soft defence + 5% per level (status.cpp:11620-11622, 7883). */
registerStatus(STATUS.angelus, {
  defenses(status, values) {
    values.def2 += Math.trunc((values.def2 * 5 * status.level) / 100)
  }
})

/**
 * Endure: magic defence + level (status.cpp:7946-7947). Not flinching has no meaning in a fight without
 * positions. It ends after 7 hits by monsters, which the fight engine counts in `hitsLeft`.
 */
registerStatus(STATUS.endure, {
  started:protectionStarted,
  end:protectionEnded,
  defenses(status, values) {
    values.mdef += status.level
  }
})

/**
 * Provoke on a monster: its attacks do + (2 + 3 × level)% and it loses (5 + 5 × level)% of both defences
 * (status.cpp:11661-11668, 7804-7805, 7891-7892; battle.cpp:4364-4365).
 */
registerStatus(STATUS.provoke, {
  // ref: status.cpp:7891-7892; players lose soft DEF, while hard DEF changes only on monsters.
  defenses(status,values){values.def2-=Math.trunc(values.def2*(5+5*status.level)/100)},
  fighter(status, fighter) {
    const lost = 5 + 5 * status.level
    fighter.def -= Math.trunc((fighter.def * lost) / 100)
    fighter.def2 -= Math.trunc((fighter.def2 * lost) / 100)
  },
  attackPercent(status) {
    return 2 + 3 * status.level
  }
})

/**
 * Magnum Break's after-effect. It changes no stat: the weapon damage rule reads it and adds 20% of a normal
 * attack's damage as Fire (`physicalDamageByHand`, battle.cpp:3756-3764).
 */
registerStatus(STATUS.weaponElement, {})
