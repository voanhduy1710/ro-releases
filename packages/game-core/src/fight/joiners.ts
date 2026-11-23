import type { Mob, Spawn } from '@ro-idle/game-data'
import { monsterCombatant } from '../combat/monster.ts'
import type { GameData } from '../data/game-data.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { effectiveCount } from '../world/crowding.ts'
import { addMonster } from './monster-target.ts'
import type { FightStep } from './world.ts'

/**
 * Extra monsters joining a fight (stage 4 Task 3; builder's call on the reference's monster AI). Positions are
 * abstract, so who is near enough to notice a fight is worked out from how crowded the map is:
 *
 * - *Aggressive* kinds (`MD_AGGRESSIVE`) look for targets within their view range (`range2`, `Mob.skillRange`,
 *   mob.cpp:1314 `mob_ai_sub_hard_activesearch`). They are rolled when a fight starts, and again every
 *   `joinRecheckMs` of the same fight at `joinRecheckPercent` of the chance - and, when `restJoinPercent` is above 0,
 *   every `joinRecheckMs` of a rest on the map at that percent, which they interrupt.
 * - *Assist* kinds (`MD_ASSIST`) answer a monster of their own kind (same monster id) that calls for help
 *   (`mob_linksearch`, mob.cpp:1013-1040, over `assist_range` cells). In the reference an assist monster calls on every
 *   attack, at most once per `MIN_MOBLINKTIME` = 1000 ms (mob.hpp:37); only idle monsters of the same monster id
 *   answer (mob.cpp:1029-1031); and a monster that was called calls again in its turn. Builder's call, following the
 *   plan's Task 3 ("once per monster"): each monster calls ONCE, when it enters the fight (the fight's own monsters at
 *   the start, and an aggressive joiner when it joins), and a monster that came because it was called does not call
 *   again. This keeps the number of rolls small and fixed, at the price of fewer assist joiners in long fights than
 *   the reference would bring.
 * - *Passive* kinds never join; nor does a monster that cannot move, nor a boss spawn.
 * - `targetWeak` kinds are aggressive only when the party's lowest base level is under their level − 5
 *   (mob.cpp:1328-1329: a target of level `>= level - 5` is skipped).
 *
 * Every roll comes from the state's random source. A map with no kind that can join uses no roll at all.
 */

export type JoinKind = 'aggressive' | 'assist'
export type JoinMoment = 'start' | 'assistCall' | 'recheck' | 'rest'

/** One monster that joined (contract A9: `masterId` is the monster that summoned it, for summons). */
export type JoinEvent = { combatantId: string; mobId: number; arrivesAtMs: number; why: JoinKind; masterId?: string }

/** The range in cells within which a monster of this kind notices a fight: its view range, or `assist_range`. */
export function joinRangeCells(mob: Mob, kind: JoinKind): number {
  return kind === 'aggressive' ? mob.skillRange : tuning.assistRangeCells
}

/**
 * The expected number of this spawn's monsters near enough to notice a fight and join it:
 * `λ = effectiveCount ÷ walkableCells × (2 × r + 1)² × factor`, with `r` the join range (`joinRangeCells`) and
 * `factor` `aggroJoinPercent` or `assistJoinPercent` ÷ 100. 0 on a map of unknown size. It does not ask whether the
 * kind joins at all (`joinsAggressively`, `answersCall`).
 */
export function joinChance(data: GameData, map: string, spawn: Spawn, kind: JoinKind): number {
  const cells = data.map(map)?.walkableCells ?? 0
  const mob = data.mob(spawn.mobId)
  if (cells <= 0 || mob === undefined) return 0
  const r = joinRangeCells(mob, kind)
  const factor = (kind === 'aggressive' ? tuning.aggroJoinPercent : tuning.assistJoinPercent) / 100
  return (effectiveCount(spawn) / cells) * (2 * r + 1) ** 2 * factor
}

/** True for a monster that can come to a fight by itself at all: it moves and is not a boss spawn. */
function canCome(mob: Mob, spawn: Spawn): boolean {
  return !spawn.boss && mob.behavior.canMove && effectiveCount(spawn) > 0
}

/**
 * True when monsters of this spawn come to a fight of a party whose lowest base level is `lowestLevel` on their
 * own: aggressive kinds; a `targetWeak` kind only when that level is under its level − 5.
 */
export function joinsAggressively(mob: Mob, spawn: Spawn, lowestLevel: number): boolean {
  if (!canCome(mob, spawn) || !mob.behavior.aggressive) return false
  return !mob.behavior.targetWeak || lowestLevel < (spawn.level ?? mob.level) - 5
}

/** True when monsters of this spawn answer a call for help from a monster with id `callerMobId`. */
export function answersCall(mob: Mob, spawn: Spawn, callerMobId: number): boolean {
  return canCome(mob, spawn) && mob.behavior.assist && mob.id === callerMobId
}

/** The lowest base level among the party's living fighters (the reference skips dead targets); Infinity with none. */
function lowestLevelIn(enc: Encounter): number {
  let lowest = Infinity
  for (const player of enc.players) if (player.kind === 'player' && player.hp > 0) lowest = Math.min(lowest, player.level)
  return lowest
}

/**
 * True when some aggressive kind of the map could come to this fight: only then are rechecks scheduled (and only
 * then is a rest on the map rolled for), so a map without one uses no roll and no extra step.
 */
export function hasAggressiveJoiners(data: GameData, map: string, enc: Encounter): boolean {
  const lowest = lowestLevelIn(enc)
  for (const spawn of data.spawnsOn(map)) {
    const mob = data.mob(spawn.mobId)
    if (mob !== undefined && joinsAggressively(mob, spawn, lowest) && joinChance(data, map, spawn, 'aggressive') > 0) return true
  }
  return false
}

function livingMonsters(enc: Encounter): number {
  let count = 0
  for (const monster of enc.monsters) if (monster.hp > 0) count++
  return count
}

/**
 * Rolls one spawn: `joinTrials` independent rolls, each with chance `λ × percent ÷ 100 ÷ joinTrials` (as
 * `rng.chance` out of 10,000, capped at 10,000, NOT rounded: a small chance stays small, it does not become 0 or 1). Each success puts one monster into the fight (`addMonster`,
 * 'joined': it goes for a random front-line member), arriving after `rng.int(2, r) × walkSpeed` ms. Stops when the
 * fight holds `maxMonstersInFight` living monsters. No roll at all when the chance is 0.
 */
function rollSpawn(step: FightStep, map: string, spawn: Spawn, mob: Mob, kind: JoinKind, percent: number, out: JoinEvent[]): void {
  const lambda = (joinChance(step.data, map, spawn, kind) * percent) / 100
  const perTrial = Math.min(10_000, (lambda / tuning.joinTrials) * 10_000)
  if (perTrial <= 0) return
  const range = Math.max(2, joinRangeCells(mob, kind))
  for (let trial = 0; trial < tuning.joinTrials; trial++) {
    if (livingMonsters(step.enc) >= tuning.maxMonstersInFight) return
    if (!step.rng.chance(perTrial)) continue
    const arrivesAtMs = step.atMs + step.rng.int(2, range) * mob.walkSpeed
    const joined = addMonster(step, monsterCombatant(mob, 'm1'), arrivesAtMs, 'joined')
    const event: JoinEvent = { combatantId: joined.id, mobId: mob.id, arrivesAtMs, why: kind }
    out.push(event)
    step.events?.push({ kind: 'monsterJoined', atMs: step.atMs, partyId: step.partyId, ...event })
  }
}

/** Every aggressive spawn of the map, at `percent` of its chance. */
function rollAggressive(step: FightStep, map: string, percent: number, out: JoinEvent[]): void {
  const lowest = lowestLevelIn(step.enc)
  for (const spawn of step.data.spawnsOn(map)) {
    const mob = step.data.mob(spawn.mobId)
    if (mob !== undefined && joinsAggressively(mob, spawn, lowest)) rollSpawn(step, map, spawn, mob, 'aggressive', percent, out)
  }
}

/** A monster of an assist kind calls for help: every spawn of its own kind on the map is rolled. */
function rollAssist(step: FightStep, map: string, caller: Combatant, out: JoinEvent[]): void {
  const callerMob = caller.mobId === null ? undefined : step.data.mob(caller.mobId)
  if (caller.hp <= 0 || callerMob === undefined || !callerMob.behavior.assist) return
  for (const spawn of step.data.spawnsOn(map)) {
    const mob = step.data.mob(spawn.mobId)
    if (mob !== undefined && answersCall(mob, spawn, callerMob.id)) rollSpawn(step, map, spawn, mob, 'assist', 100, out)
  }
}

/**
 * Rolls for monsters joining the fight of `step` (party `step.partyId`) on `map` at `step.atMs`, puts them into the
 * fight, reports a `monsterJoined` event for each and returns them in order.
 * - `start`: the fight has just begun. Aggressive kinds are rolled at full chance; then each monster that took its
 *   target now - the fight's own monsters and the aggressive joiners - calls for help if it is of an assist kind.
 * - `recheck`: aggressive kinds at `joinRecheckPercent` of the chance; aggressive joiners of an assist kind call.
 * - `rest`: like `recheck`, at `restJoinPercent` (the party sits on the map; engine/advance.ts).
 * - `assistCall`: only `caller` calls for help.
 * Changes the encounter given.
 */
export function rollJoiners(step: FightStep, map: string, moment: JoinMoment, caller?: Combatant): JoinEvent[] {
  const out: JoinEvent[] = []
  if (moment === 'assistCall') {
    if (caller !== undefined) rollAssist(step, map, caller, out)
    return out
  }
  const callers = moment === 'start' ? step.enc.monsters.filter((monster) => monster.hp > 0) : []
  const percent = moment === 'start' ? 100 : moment === 'rest' ? tuning.restJoinPercent : tuning.joinRecheckPercent
  rollAggressive(step, map, percent, out)
  for (const event of out) {
    const joiner = step.enc.monsters.find((monster) => monster.id === event.combatantId)
    if (joiner !== undefined) callers.push(joiner)
  }
  for (const monster of callers) rollAssist(step, map, monster, out)
  return out
}

/**
 * The fight has just begun on `map`: the `start` roll, and the first recheck scheduled `joinRecheckMs` later when
 * an aggressive kind could still come.
 */
export function startJoiners(step: FightStep, map: string): JoinEvent[] {
  const joined = rollJoiners(step, map, 'start')
  scheduleRecheck(step, map)
  return joined
}

/** Sets the fight's next recheck `joinRecheckMs` after `step.atMs`, or removes it when no aggressive kind can come. */
function scheduleRecheck(step: FightStep, map: string): void {
  if (hasAggressiveJoiners(step.data, map, step.enc)) step.enc.joinCheck = { atMs: step.atMs + tuning.joinRecheckMs, map }
  else delete step.enc.joinCheck
}

/**
 * The fight's recheck is due (`joinCheckDue`, fight/schedule.ts): the fight moves to its time, aggressive kinds are
 * rolled at `joinRecheckPercent` of the chance, and the next recheck is set. CHANGES the encounter given (the
 * engine's own copy).
 */
export function recheckJoiners(step: FightStep): void {
  const check = step.enc.joinCheck
  if (check === undefined) return
  rollJoiners(step, check.map, 'recheck')
  scheduleRecheck(step, check.map)
}
