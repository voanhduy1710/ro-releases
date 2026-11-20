import type { Mob } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Character, Settings } from '../state/types.ts'

/**
 * Experience for killing a monster alone, in whole points.
 * The reference scales the monster's exp when it loads the database (`mob.cpp:5077`, `5086`):
 * `exp × base_exp_rate / 100`, cut to a whole number. The killer's share is 100% (mob_dead, mob.cpp:3108-3170),
 * so nothing else changes it. Party sharing and MVP exp are not part of this stage.
 */
export function killExp(mob: Mob, settings: Settings): { base: number; job: number } {
  return {
    base: Math.floor((mob.baseExp * settings.expRate) / 100),
    job: Math.floor((mob.jobExp * settings.expRate) / 100)
  }
}

/** `death_penalty_base` and `death_penalty_job` in exp.conf: 100 out of 10,000, which is 1%. */
const PENALTY_PER_TEN_THOUSAND = 100

/** Novices lose nothing (pc.cpp:9999-10001: `(class & MAPID_SECONDMASK) != MAPID_NOVICE`). */
const NO_PENALTY_JOBS = new Set(['Novice', 'Novice_High'])

/**
 * Exp lost for one kind of exp. The reference takes 1% of the exp the current level needs (`death_penalty_type` 1,
 * pc.cpp:10019-10021 and 10033-10035), not of what the character holds, cut to a whole number, and never more
 * than the character holds (pc.cpp:10027). At the highest level nothing is lost (`death_penalty_maxlv` 0).
 */
function expLost(held: number, level: number, table: { maxLevel: number; exp: number[] } | undefined): number {
  if (table === undefined || level >= table.maxLevel) return 0
  const needed = table.exp[level - 1] ?? 0
  return Math.min(held, Math.trunc(needed * (PENALTY_PER_TEN_THOUSAND / 10000)))
}

/** The character after dying: base and job exp reduced by the death penalty. Gives back a new object. */
export function deathPenalty(character: Character, data: GameData): Character {
  if (NO_PENALTY_JOBS.has(character.job)) return character
  const base = expLost(character.baseExp, character.baseLevel, data.expTable(character.job, 'base'))
  const job = expLost(character.jobExp, character.jobLevel, data.expTable(character.job, 'job'))
  return { ...character, baseExp: character.baseExp - base, jobExp: character.jobExp - job }
}
