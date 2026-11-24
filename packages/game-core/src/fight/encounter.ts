import type { GameData } from '../data/game-data.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import { approachMs } from './approach.ts'
import type { EncounterResult } from './events.ts'
import { reachOf } from './line.ts'
import { initialTarget } from './monster-target.ts'
import { firstActionAt } from './schedule.ts'
import { canAttack, countAttackers, targetOf } from './targeting.ts'
import { firstMonsterTurnAt } from '../skills/monster-ai.ts'

/**
 * Begins a fight at game time `nowMs`. The fighters given are copied, never changed. Monster ids must be unique
 * inside the fight (`m1`, `m2` …).
 *
 * Players who can attack start swinging at once, so each first blow lands one attack animation later. A monster
 * first has to come within its own reach of its target, which stands as far away as that target's longest reach
 * (`engageRangeCells`, else its attack reach): the walk (`approachMs`) comes before its first swing, and a
 * monster that cannot move and does not reach has no action at all.
 */
export function startEncounter(players: Combatant[], monsters: Combatant[], nowMs: number, data: GameData): Encounter {
  const enc: Encounter = {
    startedAtMs: nowMs,
    nowMs,
    players: players.map((fighter) => ({ ...fighter })),
    monsters: monsters.map((fighter) => ({ ...fighter })),
    next: {},
    damageBy: {},
    tankedBy: {}
  }
  for (const monster of enc.monsters) {
    enc.damageBy[monster.id] = {}
    enc.tankedBy[monster.id] = {}
  }
  for (const fighter of enc.players) {
    if (fighter.hp > 0 && canAttack(fighter, data)) enc.next[fighter.id] = firstActionAt(fighter, nowMs)
  }

  // Each monster goes for the member who attacks it first (stage 4 Task 2), and walks to that member's reach.
  let apart = false
  const reaches: Record<string, number> = {}
  for (const monster of enc.monsters) {
    if (monster.hp <= 0) continue
    monster.targetId = initialTarget(monster, enc, null, 'attacked')
    const target = targetOf(enc, monster)
    const mob = monster.mobId === null ? undefined : data.mob(monster.mobId)
    const reach = target === null ? 1 : reachOf(target)
    reaches[monster.id] = reach
    const walk = mob === undefined ? 0 : approachMs(mob, reach)
    if (walk > 0) {
      apart = true
      enc.engageCells = Math.max(enc.engageCells ?? 0, reach)
    }
    // A monster with chase skills looks at them while it walks up (skills/monster-ai.ts).
    if (canAttack(monster, data) && walk !== Infinity) enc.next[monster.id] = walk > 0 ? firstMonsterTurnAt(monster, data, nowMs, firstActionAt(monster, nowMs + walk)) : firstActionAt(monster, nowMs + walk)
  }
  if (!apart) delete enc.engageCells
  // A monster going for a member with a shorter reach than the fight's longest starts that much closer.
  for (const monster of enc.monsters) {
    const reach = reaches[monster.id]
    if (enc.engageCells !== undefined && reach !== undefined && reach !== enc.engageCells) monster.approach = { fromMs: nowMs, cells: reach }
  }

  countAttackers(enc, data)
  return enc
}

/**
 * A copy of the encounter that the engine may change freely: the fighters, the schedule and the damage records
 * are new objects, so the original (which may be part of a saved state) stays as it is.
 */
export function openEncounter(enc: Encounter): Encounter {
  return {
    ...enc,
    players: enc.players.map((fighter) => ({ ...fighter })),
    monsters: enc.monsters.map((fighter) => ({ ...fighter })),
    next: { ...enc.next },
    damageBy: copyRecords(enc.damageBy),
    tankedBy: copyRecords(enc.tankedBy)
  }
}

function copyRecords(records: Record<string, Record<string, number>>): Record<string, Record<string, number>> {
  const copy: Record<string, Record<string, number>> = {}
  for (const id in records) copy[id] = { ...records[id] }
  return copy
}

function allDead(side: readonly Combatant[]): boolean {
  for (const fighter of side) if (fighter.hp > 0) return false
  return true
}

/** Who has won, if anyone. The death of the players is looked at first: a fight nobody survives is a loss. */
export function encounterOutcome(enc: Encounter): Exclude<EncounterResult, 'timeout'> {
  if (allDead(enc.players)) return 'playersDead'
  if (allDead(enc.monsters)) return 'playersWon'
  return 'ongoing'
}
