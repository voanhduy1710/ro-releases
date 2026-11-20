import type { GameData } from '../data/game-data.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import type { EncounterResult } from './events.ts'
import { firstActionAt } from './schedule.ts'
import { canAttack, countAttackers } from './targeting.ts'

/**
 * Begins a fight at game time `nowMs`. The fighters given are copied, never changed. Monster ids must be unique
 * inside the fight (`m1`, `m2` …). Everyone who can attack starts swinging at once, so each first blow lands one
 * attack animation later.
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
  for (const fighter of [...enc.players, ...enc.monsters]) {
    if (fighter.hp > 0 && canAttack(fighter, data)) enc.next[fighter.id] = firstActionAt(fighter, nowMs)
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
    startedAtMs: enc.startedAtMs,
    nowMs: enc.nowMs,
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

/** Who has won, if anyone. The players' death is looked at first: a fight nobody survives is a loss. */
export function encounterOutcome(enc: Encounter): Exclude<EncounterResult, 'timeout'> {
  if (allDead(enc.players)) return 'playersDead'
  if (allDead(enc.monsters)) return 'playersWon'
  return 'ongoing'
}
