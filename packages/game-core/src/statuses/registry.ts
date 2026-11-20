import type { Stat, Stats } from '@ro-idle/game-data'
import type { Combatant, CombatantStatus } from '../state/types.ts'

/**
 * What a status does, by the status's name in `statuses.json` (contract A5). A status is plain data on the
 * fighter (`Combatant.statuses`) and on the character (`Character.statuses`); the handler turns it into numbers
 * each time the fighter is worked out again. Stage 3 has only timed buffs; stage 5 adds hooks for ailments.
 */
export type StatusHandler = {
  /**
   * A player's stats: changes `stats` in place. It runs after job bonuses, passive skills and gear are in, in the
   * order the statuses were registered. `fromCards(stat)` is the part of a stat that cards give, which some
   * statuses leave out of a percentage.
   */
  stats?(status: CombatantStatus, stats: Stats, fromCards: (stat: Stat) => number): void
  /** A player's defences, after they are worked out from the stats: changes `values` in place. */
  defenses?(status: CombatantStatus, values: StatusDefenses): void
  /** A fighter that is not built from a character (a monster): changes its numbers in place. */
  fighter?(status: CombatantStatus, fighter: Combatant): void
  /** Percentage points added to the damage of the fighter's weapon attacks (`battle_get_atkpercent`). */
  attackPercent?(status: CombatantStatus): number
}

/** The derived values of a player that stage 3's statuses change. */
export type StatusDefenses = { def2: number; mdef: number }

type Statuses = Readonly<Record<string, CombatantStatus>>

const handlers = new Map<string, StatusHandler>()

/** Adds a status. The order of registration is the order in which statuses change a player's stats. */
export function registerStatus(name: string, handler: StatusHandler): void {
  handlers.set(name, handler)
}

export function hasStatusHandler(name: string): boolean {
  return handlers.has(name)
}

/** Nearly every fighter has no status at all, and this is asked at every blow: it must cost nothing then. */
function isEmpty(statuses: Statuses): boolean {
  for (const _name in statuses) return false
  return true
}

/** Runs `use` for each active status that has a handler, in registration order. */
function forEachActive(statuses: Statuses, use: (handler: StatusHandler, status: CombatantStatus) => void): void {
  if (isEmpty(statuses)) return
  for (const [name, handler] of handlers) {
    const status = statuses[name]
    if (status !== undefined) use(handler, status)
  }
}

export function applyStatusStats(statuses: Statuses, stats: Stats, fromCards: (stat: Stat) => number): void {
  forEachActive(statuses, (handler, status) => handler.stats?.(status, stats, fromCards))
}

export function applyStatusDefenses(statuses: Statuses, values: StatusDefenses): void {
  forEachActive(statuses, (handler, status) => handler.defenses?.(status, values))
}

/** Applies the statuses of a fighter that was just built from its monster. Changes the fighter given. */
export function applyStatusesToFighter(fighter: Combatant): void {
  forEachActive(fighter.statuses, (handler, status) => handler.fighter?.(status, fighter))
}

/** Damage of the fighter's weapon attacks in percent, 100 when no status changes it (battle.cpp:4355-4375). */
export function attackPercentOf(fighter: Combatant): number {
  let percent = 100
  forEachActive(fighter.statuses, (handler, status) => {
    percent += handler.attackPercent?.(status) ?? 0
  })
  return percent
}
