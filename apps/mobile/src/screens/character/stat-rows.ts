import { STATS, type Stat } from '@ro-idle/game-data'
import { isRuleError, raiseStat, refineBonus, statRaiseCost, type Character, type Derived } from '@ro-idle/game-core'

/** One of the six stats as the status window lists it. */
export interface StatRow {
  stat: Stat
  /** `STR`. */
  label: string
  /** What the player raised. */
  base: number
  /** What the job and the gear add on top (0 when nothing). */
  bonus: number
  /** Stat points the next raise costs; null at the highest value. */
  cost: number | null
  canRaise: boolean
  /** Why the + is off, in plain words, when it is. */
  reason: string | null
}

/** The six stat rows. Whether a raise is possible is asked of the engine itself (`raiseStat`), not worked out here. */
export function statRows(character: Character, derived: Pick<Derived, 'stats'>): StatRow[] {
  return STATS.map((stat) => {
    const attempt = raiseStat(character, stat)
    const refused = isRuleError(attempt)
    const atMax = refused && attempt.kind === 'stat-at-max'
    return {
      stat,
      label: stat.toUpperCase(),
      base: character.stats[stat],
      bonus: derived.stats[stat] - character.stats[stat],
      cost: atMax ? null : statRaiseCost(character.stats[stat]),
      canRaise: !refused,
      reason: refused ? attempt.message : null
    }
  })
}

/** How many single raises of `stat` the character can pay for, at most `wanted` (for the "×10" setting). */
export function affordableRaises(character: Character, stat: Stat, wanted: number): number {
  let current = character
  let done = 0
  while (done < wanted) {
    const next = raiseStat(current, stat)
    if (isRuleError(next)) break
    current = next
    done += 1
  }
  return done
}

/** "10+3" as the status window prints a stat: what was raised, then what the job, skills and gear add. */
export function statText(row: Pick<StatRow, 'base' | 'bonus'>): string {
  if (row.bonus === 0) return String(row.base)
  return `${row.base}${row.bonus > 0 ? '+' : ''}${row.bonus}`
}

/** The right-hand column of the client's status window, each value as it prints it. */
export interface StatusNumbers {
  atk: string
  matk: string
  hit: string
  critical: string
  def: string
  mdef: string
  flee: string
  aspd: string
  statusPoint: string
  /** No guilds in this game: always empty. */
  guild: string
}

/**
 * The numbers beside the stats as a Pre-Renewal client shows them. The split around each "+" is rAthena's
 * (reference/src/map/pc.hpp:1254-1272, the `#else` of `RENEWAL`, sent by clif.cpp:4142-4161 and 3698-3731):
 * - Atk: `batk + rhw.atk + lhw.atk` + `rhw.atk2 + lhw.atk2` (atk2 is the refine attack, status.cpp:3957).
 *   The arrow's attack is `bonus.arrow_atk` (status.cpp:4045), in neither side.
 * - Matk: `matk_min ~ matk_max`.
 * - Def: hard `def` + soft `def2`. Mdef: hard `mdef` + `mdef2 - VIT/2`, never below 0 (clif.cpp:3713-3722).
 * - Flee: `flee` + `flee2 / 10` (perfect dodge, kept times 10). Critical: `cri / 10`. Both cut off, not rounded.
 * - Aspd: what the window shows for the attack motion (`(2000 - amotion) / 10`).
 */
export function statusNumbers(character: Pick<Character, 'statPoints'>, derived: Derived): StatusNumbers {
  const refine = refineBonus(derived.bonuses)
  const leftAtk = derived.leftWeapon?.atk ?? 0
  const leftRefine = derived.leftWeapon === null ? 0 : refine.leftWeaponAtk
  return {
    atk: `${derived.baseAtk + derived.weaponAtk + leftAtk} + ${refine.weaponAtk + leftRefine}`,
    matk: `${derived.matkMin} ~ ${derived.matkMax}`,
    hit: String(derived.hit),
    critical: String(Math.trunc(derived.critical / 10)),
    def: `${derived.def} + ${derived.def2}`,
    mdef: `${derived.mdef} + ${Math.max(0, derived.mdef2 - Math.trunc(derived.stats.vit / 2))}`,
    flee: `${derived.flee} + ${Math.trunc(derived.perfectDodge / 10)}`,
    aspd: String(derived.aspd),
    statusPoint: String(character.statPoints),
    guild: ''
  }
}

/** "110 / 3520": weight carried and the limit, in whole weight units. */
export function weightText(derived: Pick<Derived, 'weightCarried' | 'weightLimit'>): string {
  return `${Math.floor(derived.weightCarried / 10)} / ${Math.floor(derived.weightLimit / 10)}`
}
