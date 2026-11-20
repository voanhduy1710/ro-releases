/**
 * One status change (buff, debuff or ailment) as the reference's status database defines it.
 * Names such as `Signumcrucis` are spelled exactly as in `db/pre-re/status.yml`; the lists below use the same
 * spelling (the meaning of each word is in `reference/doc/status.txt`).
 */
export type Status = {
  /** Status name. */
  name: string
  /** Client icon name (`EFST_...`); `EFST_BLANK` when the reference gives none. */
  icon: string
  /** Skill whose `Duration2` is this status's default duration; null for none. */
  durationLookup: string | null
  /** States the status puts its owner in, such as `NoMove`, `NoCast`, `NoAttack`. */
  states: string[]
  /** Which stats the game must recalculate while the status is on, such as `Str`, `Def`, `Speed`. */
  calcFlags: string[]
  /** Body-state effect (`Stone`, `Freeze`, `Stun`...); only one can be active. Null for none. */
  opt1: string | null
  /** Health-state effects such as `Poison`, `Curse`, `Silence`. */
  opt2: string[]
  /** Look effects such as `Quicken`, `OverThrust`. */
  opt3: string[]
  /** Option effects such as `Hide`, `Cloak`. */
  options: string[]
  /** Event flags such as `Debuff`, `BossResist`, `RemoveOnDamaged`, `NoDispell`. */
  flags: string[]
  /** Lowest success chance after resistances, out of 10,000. */
  minRate: number
  /** Shortest duration in milliseconds after resistances. */
  minDuration: number
  /** Statuses that stop this one from starting. */
  fail: string[]
  /** Statuses that end when this one starts. */
  endOnStart: string[]
  /** Statuses that end when this one starts, and then this one does not take effect. */
  endReturn: string[]
  /** Statuses that end when this one ends. */
  endOnEnd: string[]
  /** Raw rAthena script run when the status starts (item bonuses); null for none. Kept for reference only. */
  script: string | null
}
