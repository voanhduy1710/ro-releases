import type { Stat, Stats } from '@ro-idle/game-data'
import type { Combatant, CombatantStatus } from '../state/types.ts'
import type { FightStep } from '../fight/world.ts'

export type StatusEndReason = 'expired' | 'removed' | 'death' | 'replaced'
export type StatusContext = {
  step: FightStep
  self: Combatant
  name: string
  status: Readonly<CombatantStatus>
}
export type IncomingHit = { sourceId: string; amount: number; kind: 'weapon'|'magic'|'misc'; ranged: boolean; skillId: number|null; blocked: boolean }
export type OutgoingHit = { targetId: string; amount: number; kind: 'weapon'|'magic'|'misc'; skillId: number|null }

/**
 * What a status does, by the status's name in `statuses.json` (contract A5). A status is plain data on the
 * fighter (`Combatant.statuses`) and on the character (`Character.statuses`); the handler turns it into numbers
 * each time the fighter is worked out again. Stage 3 has only timed buffs; stage 5 adds hooks for ailments.
 */
export type StatusHandler = {
  start?(ctx: StatusContext): number[]
  modify?(status: CombatantStatus, fighter: Combatant): void
  tickMs?: number
  tick?(ctx: StatusContext): void
  end?(ctx: StatusContext, reason: StatusEndReason): void
  onDamageTaken?(ctx: StatusContext, hit: IncomingHit): IncomingHit
  onAttackLanded?(ctx: StatusContext, hit: OutgoingHit): void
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
let revision=0
const activeCache=new WeakMap<Statuses,{revision:number;entries:[StatusHandler,CombatantStatus][]}>()

/** Adds a status. The order of registration is the order in which statuses change a player's stats. */
export function registerStatus(name: string, handler: StatusHandler): void {
  handlers.set(name.toLowerCase(), handler)
  revision++
}

export function hasStatusHandler(name: string): boolean {
  return handlers.has(name.toLowerCase())
}

export function statusHandler(name: string): StatusHandler | undefined { return handlers.get(name.toLowerCase()) }

/** Nearly every fighter has no status at all, and this is asked at every blow: it must cost nothing then. */
function isEmpty(statuses: Statuses): boolean {
  for (const _name in statuses) return false
  return true
}

/** Runs `use` for each active status that has a handler, in registration order. */
function forEachActive(statuses: Statuses, use: (handler: StatusHandler, status: CombatantStatus) => void): void {
  if (isEmpty(statuses)) return
  let cached=activeCache.get(statuses)
  if(cached?.revision!==revision){
    const indexed=new Map(Object.entries(statuses).map(([name,status])=>[name.toLowerCase(),status]))
    const entries:[StatusHandler,CombatantStatus][]=[]
    for(const [name,handler] of handlers){const status=indexed.get(name);if(status!==undefined) entries.push([handler,status])}
    cached={revision,entries};activeCache.set(statuses,cached)
  }
  for(const [handler,status] of cached.entries) use(handler,status)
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
  applyFinalStatusModifiers(fighter)
}

/** Final derived values, after the existing stat/defense hooks; applies to players and monsters alike. */
export function applyFinalStatusModifiers(fighter: Combatant): void {
  forEachActive(fighter.statuses, (handler,status)=>handler.modify?.(status,fighter))
  fighter.hit=Math.max(1,Math.min(32767,fighter.hit))
  fighter.flee=Math.max(1,Math.min(32767,fighter.flee))
  fighter.def=Math.max(-128,Math.min(127,fighter.def))
  fighter.mdef=Math.max(-128,Math.min(127,fighter.mdef))
}

/** Damage of the fighter's weapon attacks in percent, 100 when no status changes it (battle.cpp:4355-4375). */
export function attackPercentOf(fighter: Combatant): number {
  let percent = 100
  forEachActive(fighter.statuses, (handler, status) => {
    percent += handler.attackPercent?.(status) ?? 0
  })
  return percent
}
