import { SKILL } from '../skills/ids.ts'
import type { Character } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import {statusEntry} from '../statuses/registry.ts'

/**
 * The owner's rest rule (design 6.3), which replaces Ragnarok's regeneration: nothing comes back while standing
 * or fighting. A character that sits regenerates nothing for 10 seconds, then every second 4% of its maximum HP
 * and of its maximum SP, and stands up when both are full. Increase HP Recovery and Increase SP Recovery raise
 * their share. Every number is in `tuning.ts`.
 */

/** Share of the maximum one tick gives this character, in hundredths of a percent. */
export function regenBasisPoints(character: Character): { hp: number; sp: number } {
  if(statusEntry(character.statuses,'Berserk')!==undefined) return {hp:0,sp:0}
  const lock=statusEntry(character.statuses,'Regeneration')?.[1].vals?.[2] ?? 0
  const perLevel = tuning.recoverySkillBonusBasisPointsPerLevel
  return {
    hp: lock&1?0:tuning.sitRegenBasisPoints + perLevel * (character.skills[SKILL.SM_RECOVERY] ?? 0)+(statusEntry(character.statuses,'TensionRelax')===undefined?0:tuning.tensionRelaxRestBonusBasisPoints),
    sp: lock&2?0:tuning.sitRegenBasisPoints + perLevel * (character.skills[SKILL.MG_SRECOVERY] ?? 0)+(statusEntry(character.statuses,'Magnificat')===undefined?0:tuning.magnificatRestSpBonusBasisPoints)
      +tuning.meditatioRestSpBonusBasisPointsPerLevel*(character.skills[363] ?? 0) // HP_MEDITATIO
  }
}

/** Game time of the first regeneration tick of a rest that began at `sinceMs`. */
export function firstRestTickAt(sinceMs: number): number {
  return sinceMs + tuning.sitRegenDelayMs + tuning.sitRegenTickMs
}

/** Which tick of its rest this is: 1 for the first. */
export function restTickNumber(sinceMs: number, tickAtMs: number): number {
  return Math.floor((tickAtMs - sinceMs - tuning.sitRegenDelayMs) / tuning.sitRegenTickMs)
}

/**
 * What tick number `tick` gives of a pool with this maximum. The ticks of a rest add up to exactly
 * `max × share × ticks`, so 25 ticks of 4% fill any pool however small; a single tick therefore gives the
 * difference between two running totals, which for a small pool is sometimes 0 and sometimes 1.
 */
export function restGain(max: number, basisPoints: number, tick: number): number {
  if (tick < 1) return 0
  return Math.floor((max * basisPoints * tick) / 10_000) - Math.floor((max * basisPoints * (tick - 1)) / 10_000)
}
