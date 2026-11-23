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

/** A label and a value of the derived-numbers block. */
export interface DerivedLine {
  label: string
  value: string
}

const tenths = (value: number): string => (value / 10).toFixed(1)

/**
 * The numbers under the stats as the Ragnarok status window prints them: ATK and DEF as "status + equipment",
 * MATK as a range, Flee with perfect dodge after the plus, critical in percent. The engine keeps critical and
 * perfect dodge times 10 and weights in tenths.
 */
export function derivedLines(derived: Derived): DerivedLine[] {
  const weapon = derived.weaponAtk + refineBonus(derived.bonuses).weaponAtk + derived.arrowAtk
  return [
    { label: 'Atk', value: `${derived.baseAtk} + ${weapon}` },
    { label: 'Matk', value: `${derived.matkMin} ~ ${derived.matkMax}` },
    { label: 'Def', value: `${derived.def} + ${derived.def2}` },
    { label: 'Mdef', value: `${derived.mdef} + ${derived.mdef2}` },
    { label: 'Hit', value: String(derived.hit) },
    { label: 'Flee', value: `${derived.flee} + ${tenths(derived.perfectDodge)}` },
    { label: 'Critical', value: tenths(derived.critical) },
    { label: 'Aspd', value: String(derived.aspd) }
  ]
}

/** "110 / 3520": weight carried and the limit, in whole weight units. */
export function weightText(derived: Pick<Derived, 'weightCarried' | 'weightLimit'>): string {
  return `${Math.floor(derived.weightCarried / 10)} / ${Math.floor(derived.weightLimit / 10)}`
}
