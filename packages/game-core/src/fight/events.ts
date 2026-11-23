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
  | {kind:'engineWarning';atMs:number;partyId:PartyId|null;skillId:number;message:string}
  | AttackEvent
  | DeathEvent
  | EncounterStartEvent
  | EncounterEndEvent
  | ExpEvent
  | ExpLossEvent
  | LevelUpEvent
  | DropEvent
  | CastStartEvent
  | CastCancelEvent
  | SkillUsedEvent
  | SkillDamageEvent
  | HealEvent
  | StatusStartEvent
  | StatusEndEvent
  | StatusTickEvent
  | ItemUsedEvent
  | SatEvent
  | StoodEvent
  | RegenEvent
  | TravelStartedEvent
  | ArrivedEvent
  | RestockedEvent
  | RestockFailedEvent
  | {kind:'zonePlaced';atMs:number;partyId:PartyId|null;zoneId:string;skillId:number;ownerId:string;endsAtMs:number}
  | {kind:'zoneEnded';atMs:number;partyId:PartyId|null;zoneId:string;skillId:number;reason:'expired'|'used'|'removed'}
  | {kind:'monsterJoined';atMs:number;partyId:PartyId|null;id:string;mobId:number;masterId:string|null;skillId:number}
  | {kind:'monsterLeft';atMs:number;partyId:PartyId|null;id:string;reason:'teleport'|'masterDied'|'suicide'}
  | {kind:'monsterChanged';atMs:number;partyId:PartyId|null;id:string;mobId:number}
  | {kind:'emotion';atMs:number;partyId:PartyId|null;sourceId:string;emotion:number}
  | {kind:'knockedBack';atMs:number;partyId:PartyId|null;id:string;cells:number;delayMs:number}
  /** A job change quest started (`startJobChange`, `rebirth`); the character becomes `job` at `readyAtMs`. */
  | {kind:'jobChangeStarted';atMs:number;characterId:CharacterId;job:string;readyAtMs:number}
  /** A job change finished: the character is now `job` (at `atMs`, its `readyAtMs`). */
  | {kind:'jobChanged';atMs:number;characterId:CharacterId;job:string}

export type StatusTickEvent = {kind:'statusTick';atMs:number;partyId:PartyId|null;id:string;status:string;damage:number;hp:number}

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

/**
 * The events below are stage 3's. Screens may not read an `Encounter`, so each carries the HP and SP its fighter
 * has left (`hp`, `sp`); the bars are drawn from these and from `AttackEvent.targetHp`.
 */

/** A fighter began to cast; the skill takes effect `castMs` later unless a `castCancel` comes first. */
export type CastStartEvent = {
  kind: 'castStart'
  atMs: number
  partyId: PartyId | null
  sourceId: string
  targetId: string
  skillId: number
  level: number
  castMs: number
}

/** A cast was broken off: the caster was hit, or the target was gone when the cast ended. Nothing was paid. */
export type CastCancelEvent = { kind: 'castCancel'; atMs: number; partyId: PartyId | null; sourceId: string; skillId: number }

/**
 * A skill took effect and its cost was paid. `hp` and `sp` are the user's after paying. What it did follows as
 * `skillDamage`, `heal` and `statusStart` events at the same time.
 */
export type SkillUsedEvent = {
  kind: 'skillUsed'
  atMs: number
  partyId: PartyId | null
  sourceId: string
  targetId: string
  skillId: number
  level: number
  hp: number
  sp: number
}

/** What a skill did to one target. A `death` event follows when `killed`. */
export type SkillDamageEvent = {
  kind: 'skillDamage'
  atMs: number
  partyId: PartyId | null
  sourceId: string
  targetId: string
  skillId: number
  outcome: 'hit' | 'miss'
  /** All hits together; a miss can still carry damage (Envenom's flat part). */
  damage: number
  /** Number of hits to show. */
  hits: number
  targetHp: number
  killed: boolean
}

/** A fighter was healed by a skill. `amount` is what the heal was worth, `hp` what the target has now. */
export type HealEvent = {
  kind: 'heal'
  atMs: number
  partyId: PartyId | null
  sourceId: string
  targetId: string
  skillId: number
  amount: number
  hp: number
}

/** A status began (or was renewed) on a fighter. */
export type StatusStartEvent = {
  kind: 'statusStart'
  atMs: number
  partyId: PartyId | null
  id: string
  status: string
  level: number
  endsAtMs: number
}

/** A status on a fighter ran out or was used up. */
export type StatusEndEvent = { kind: 'statusEnd'; atMs: number; partyId: PartyId | null; id: string; status: string }

/** A character used one carried item. `left` is how many it still carries. */
export type ItemUsedEvent = {
  kind: 'itemUsed'
  atMs: number
  partyId: PartyId | null
  characterId: CharacterId
  itemId: number
  hpGained: number
  spGained: number
  hp: number
  sp: number
  left: number
}

/** A character sat down to rest between fights. */
export type SatEvent = { kind: 'sat'; atMs: number; partyId: PartyId; characterId: CharacterId; hp: number; sp: number }

/** A character stood up: the rest is over. */
export type StoodEvent = { kind: 'stood'; atMs: number; partyId: PartyId; characterId: CharacterId; hp: number; sp: number }

/** One tick of regeneration while sitting. */
export type RegenEvent = {
  kind: 'regen'
  atMs: number
  partyId: PartyId
  characterId: CharacterId
  hpGained: number
  spGained: number
  hp: number
  sp: number
}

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

/**
 * The events below are about a party's trips (stage 3 Task 7).
 *
 * A party set out by itself: to its town because a restock item ran out (`restock`) or everyone died
 * (`death`), or from its town to its farming map (`toMap`). `route` is the maps it passes, ending with where
 * it is going. A trip started by the `setPartyMap` command raises no event: commands return none, and the state
 * shows it.
 */
export type TravelStartedEvent = {
  kind: 'travelStarted'
  atMs: number
  partyId: PartyId
  from: string
  route: string[]
  to: 'map' | 'town'
  arriveAtMs: number
  reason: 'restock' | 'death' | 'toMap'
}

/** A party reached the end of its route: its farming map or its town. */
export type ArrivedEvent = { kind: 'arrived'; atMs: number; partyId: PartyId; map: string; at: 'map' | 'town' }

/**
 * A party was served in town: everyone healed (a `regen` event each, for the bars) and the restock lists filled
 * as far as storage, zeny and weight allowed. `bought` has a line for each item a character got; it may be empty.
 */
export type RestockedEvent = {
  kind: 'restocked'
  atMs: number
  partyId: PartyId
  town: string
  bought: { characterId: CharacterId; itemId: number; fromStorage: number; fromShop: number }[]
  zenySpent: number
}

/** After a restock a character still has none of an item on its list: the party stays in town (`held`). */
export type RestockFailedEvent = {
  kind: 'restockFailed'
  atMs: number
  partyId: PartyId
  missing: { characterId: CharacterId; itemId: number }[]
}
