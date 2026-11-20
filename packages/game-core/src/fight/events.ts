import type { CharacterId, ItemInstanceId, PartyId } from '../state/types.ts'
import type { AttackResult } from '../combat/physical.ts'

/** How a fight ended, or `ongoing` while it has not. */
export type EncounterResult = 'ongoing' | 'playersWon' | 'playersDead' | 'timeout'

/**
 * Everything that happens in the game, as small plain records. The app animates and logs from these alone; it
 * never looks inside an `Encounter`. `atMs` is game time (`GameState.clockMs` scale), and events arrive in time
 * order. Any stage may add kinds; a reader ignores the kinds it does not know.
 */
export type GameEvent =
  | AttackEvent
  | DeathEvent
  | EncounterStartEvent
  | EncounterEndEvent
  | ExpEvent
  | ExpLossEvent
  | LevelUpEvent
  | DropEvent

/**
 * One normal attack, at the moment the blow lands. Ids are combatant ids: a character id or `m1`, `m2` …
 * Monster ids are only unique inside one fight, so `partyId` says whose fight it is; it is null for a fight
 * stepped on its own, outside a game.
 */
export type AttackEvent = {
  kind: 'attack'
  atMs: number
  partyId: PartyId | null
  sourceId: string
  targetId: string
  outcome: AttackResult['outcome']
  /** All the damage dealt, both hands and every hit together; 0 for a miss or a dodge. */
  damage: number
  /** 2 for a double attack, otherwise 1. */
  hits: number
  /** The part of `damage` that came from a second weapon or a katar's off-hand; 0 otherwise. */
  leftHandDamage: number
  /** HP the target has left. */
  targetHp: number
  /** True when this attack killed the target; a `death` event follows. */
  killed: boolean
}

/** A fighter died. `id` is a combatant id inside the fight of `partyId` (null as for an attack). */
export type DeathEvent = { kind: 'death'; atMs: number; partyId: PartyId | null; id: string }

/** A party met monsters. Enough to draw them: each monster's id in the fight and what it is. */
export type EncounterStartEvent = {
  kind: 'encounterStart'
  atMs: number
  partyId: PartyId
  map: string
  monsters: { id: string; mobId: number }[]
}

export type EncounterEndEvent = {
  kind: 'encounterEnd'
  atMs: number
  partyId: PartyId
  result: Exclude<EncounterResult, 'ongoing'>
}

/** Exp given to a character (after the rate setting, before any cut at a level up). */
export type ExpEvent = { kind: 'exp'; atMs: number; characterId: CharacterId; base: number; job: number }

/** Exp a character lost by dying. */
export type ExpLossEvent = { kind: 'expLoss'; atMs: number; characterId: CharacterId; base: number; job: number }

/** A character's base level, job level or both went up; the levels are the new ones. */
export type LevelUpEvent = { kind: 'levelUp'; atMs: number; characterId: CharacterId; baseLevel: number; jobLevel: number }

/** An item went into the shared storage. `pieceId` is set when it became a piece of equipment. */
export type DropEvent = {
  kind: 'drop'
  atMs: number
  partyId: PartyId
  /** The monster it came from. */
  mobId: number
  itemId: number
  amount: number
  pieceId: ItemInstanceId | null
}
