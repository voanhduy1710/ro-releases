import type { Character } from '../state/types.ts'
import type { GameData } from '../data/game-data.ts'

/** Most base exp a character at the highest base level can hold: reference src/config/const.hpp:73. */
export const MAX_LEVEL_BASE_EXP = 99999999
/** Most job exp a character at the highest job level can hold: reference src/config/const.hpp:75. */
export const MAX_LEVEL_JOB_EXP = 999999999

export type GainExpResult = {
  character: Character
  levelsGained: { base: number; job: number }
  /** True when a base level up happened: the caller sets HP and SP to their (derived) maximum, as the reference does. */
  restoreHpSp: boolean
}

type Track = { level: number; exp: number }

/**
 * Adds exp to one track and levels it up. Follows reference pc_checkbaselevelup / pc_checkjoblevelup
 * (pc.cpp:8244 and 8317) with the default `multi_level_up: no` (conf/battle/exp.conf:19): exp left over after a level
 * is cut to one less than that level needed, but may still carry the character through further levels if it is
 * enough. `onLevelUp` is told the level just left.
 */
function addExp(
  track: Track,
  gain: number,
  maxLevel: number,
  maxExp: number,
  table: readonly number[],
  onLevelUp: (levelLeft: number) => void
): void {
  // pc_gainexp (pc.cpp:8482): at the highest level the exp bar is capped instead of levelling.
  if (track.level >= maxLevel) gain = Math.min(gain, Math.max(0, maxExp - track.exp))
  track.exp += gain

  let next = table[track.level - 1]
  if (!next || track.exp < next || track.level >= maxLevel) return
  do {
    track.exp -= next
    if (track.exp > next - 1) track.exp = next - 1
    onLevelUp(track.level)
    track.level++
    if (track.level >= maxLevel) {
      track.exp = Math.min(track.exp, maxExp)
      break
    }
    next = table[track.level - 1] ?? 0
  } while (next > 0 && track.exp >= next)
}

/**
 * Gives base and job exp (already multiplied by any rates) and applies level ups: stat points from the table per base
 * level, one skill point per job level, levels stop at the job's maximums.
 */
export function gainExp(character: Character, base: number, job: number, data: GameData): GainExpResult {
  const jobInfo = data.job(character.job)
  const baseTable = data.expTable(character.job, 'base')
  const jobTable = data.expTable(character.job, 'job')
  if (jobInfo === undefined || baseTable === undefined || jobTable === undefined) {
    return { character, levelsGained: { base: 0, job: 0 }, restoreHpSp: false }
  }

  const baseTrack: Track = { level: character.baseLevel, exp: character.baseExp }
  const jobTrack: Track = { level: character.jobLevel, exp: character.jobExp }
  let statPoints = character.statPoints
  let skillPoints = character.skillPoints
  const points = data.statPoints.points

  if (base > 0) {
    addExp(baseTrack, base, jobInfo.maxBaseLevel, MAX_LEVEL_BASE_EXP, baseTable.exp, (left) => {
      // pc_gets_status_point(level): the table holds running totals, so the gain is the step to the next entry.
      statPoints += (points[left] ?? 0) - (points[left - 1] ?? 0)
    })
  }
  if (job > 0) {
    addExp(jobTrack, job, jobInfo.maxJobLevel, MAX_LEVEL_JOB_EXP, jobTable.exp, () => {
      skillPoints++
    })
  }

  const levelsGained = { base: baseTrack.level - character.baseLevel, job: jobTrack.level - character.jobLevel }
  return {
    character: {
      ...character,
      baseLevel: baseTrack.level,
      baseExp: baseTrack.exp,
      jobLevel: jobTrack.level,
      jobExp: jobTrack.exp,
      statPoints,
      skillPoints
    },
    levelsGained,
    // status_percent_heal(sd, 100, 100) at the end of pc_checkbaselevelup (pc.cpp:8277), not after a job level up.
    restoreHpSp: levelsGained.base > 0
  }
}
