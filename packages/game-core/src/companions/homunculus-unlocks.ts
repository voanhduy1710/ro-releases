import type { HomunculusSkill } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Homunculus } from './types.ts'

/** ref: src/map/homunculus.cpp:337-354: gates apply only before a skill enters the tree. */
export function homunculusEntryUnlocked(h: Homunculus, entry: HomunculusSkill): boolean {
  return (h.skills[entry.skillId] ?? 0) > 0 || h.unlockedSkills?.includes(entry.skillId) === true ||
    ((!entry.needsEvolution || h.evolved) && h.intimacy >= entry.minIntimacy * 100 && h.level >= entry.minLevel &&
      entry.requires.every(need => (h.skills[need.skillId] ?? 0) >= need.level))
}

/**
 * Keep earned tree entries even when intimacy subsequently falls (homunculus.cpp:327-356).
 * Only volatile gates need a saved marker: level and learned prerequisites never fall in normal play.
 * Missing markers in old v4 saves safely derive eligibility from their current state or known skills.
 */
export function withHomunculusUnlocks(h: Homunculus, data: GameData): Homunculus {
  const earned = data.homunculus.kinds.find(row => row.class === h.kind)?.skills.filter(entry =>
    (entry.needsEvolution || entry.minIntimacy > 0) && homunculusEntryUnlocked(h, entry)).map(entry => entry.skillId) ?? []
  const added = earned.filter(id => !h.unlockedSkills?.includes(id))
  return added.length === 0 ? h : { ...h, unlockedSkills: [...(h.unlockedSkills ?? []), ...added].sort((a, b) => a - b) }
}
