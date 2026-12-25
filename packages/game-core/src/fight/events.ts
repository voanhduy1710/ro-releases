import type { Stat } from '@ro-idle/game-data'
import type { CharacterId, ItemInstanceId, PartyId } from '../state/types.ts'
import type { AttackResult } from '../combat/physical.ts'
import type { CompanionEvent } from '../companions/events.ts'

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
  | PointsSpentEvent
  | RefinedEvent
  | RefineFailedEvent
  | AutoSoldEvent
  | CardSlottedEvent
  | BoxesOpenedEvent
  | JobChangeStartedEvent
  | JobChangedEvent
  | JobChangeDroppedEvent
  | JobChangeRejoinedEvent
  | JobChangeNotRejoinedEvent
  | BossRespawnedEvent
  | BossDefeatedEvent
  | MvpEvent
  | CompanionEvent
  | RevivedEvent
  | MonsterJoinedEvent
  | PartyWipedEvent
  | PartyHeldEvent
  | BackgroundProgressEvent
  | {kind:'zonePlaced';atMs:number;partyId:PartyId|null;zoneId:string;skillId:number;ownerId:string;endsAtMs:number}
  | {kind:'zoneEnded';atMs:number;partyId:PartyId|null;zoneId:string;skillId:number;reason:'expired'|'used'|'removed'}
  | {kind:'monsterLeft';atMs:number;partyId:PartyId|null;id:string;reason:'teleport'|'masterDied'|'suicide'}
  | {kind:'monsterChanged';atMs:number;partyId:PartyId|null;id:string;mobId:number}
  | {kind:'emotion';atMs:number;partyId:PartyId|null;sourceId:string;emotion:number}
  | {kind:'knockedBack';atMs:number;partyId:PartyId|null;id:string;cells:number;delayMs:number}

/**
 * Stage 4 Task 6 (background/apply.ts): what a party advanced by measured rates was paid from `fromMs` to `atMs` -
 * one at the end of each chunk and one at the end of each call for a chunk still open. Kills, exp, items used and
 * deaths are whole amounts; `zeny` is what the fights themselves cost (below 0) and what was stolen (Mug) together;
 * `drops` and `pieces` are everything rolled from the kills and stolen (rare ones also get a `drop` event), and `autoSoldZeny` what auto-sell rules
 * made of them. `travelZeny` is the Kafra fees of the trips it set out on and `townTrips` its trips to town because a
 * restock item ran out (stage 4 Task 7; the trips themselves are not summary events). Adding these up over a time
 * away gives its summary (stage 4 Task 7, background/catch-up.ts).
 */
export type BackgroundProgressEvent = {
  kind: 'backgroundProgress'
  atMs: number
  partyId: PartyId
  fromMs: number
  kills: Record<number, number>
  exp: Record<CharacterId, { base: number; job: number }>
  used: Record<CharacterId, Record<number, number>>
  deaths: number
  zeny: number
  drops: Record<number, number>
  pieces: ItemInstanceId[]
  autoSoldZeny: number
  travelZeny: number
  townTrips: number
  /** Final review F3: exp each homunculus (by owner id) was paid by rates, and the levels it gained from it; left out when none. */
  homunculusExp?: Record<CharacterId, number>
  homunculusLevels?: Record<CharacterId, number>
}

/**
 * Stage 4 Task 3 (`fight/joiners.ts`): a monster came into the fight by itself - an aggressive one that noticed it,
 * or one of the caller's own kind answering a call for help. It is there, and may act, from `arrivesAtMs` on.
 * `masterId` (contract A9) is the monster that summoned it, for summons; left out otherwise.
 */
export type MonsterJoinedEvent = {
  kind: 'monsterJoined'
  atMs: number
  partyId: PartyId | null
  combatantId: string
  mobId: number
  arrivesAtMs: number
  why: 'aggressive' | 'assist' | 'summon'
  masterId?: string
  /** A summon (stage 5 Task 12, skills/monster-ai.ts): the skill its master used. */
  skillId?: number
}

/**
 * Stage 4 Task 4 (`party/wipe.ts`): every member of the party died. It is in its town at once, being served;
 * `wipeStreak` is the number of wipes in a row, this one included.
 */
export type PartyWipedEvent = { kind: 'partyWiped'; atMs: number; partyId: PartyId; town: string; wipeStreak: number }

/** Stage 4 Task 4: the party stopped in its town and waits for the player (`resumeParty`). */
export type PartyHeldEvent = { kind: 'partyHeld'; atMs: number; partyId: PartyId; reason: 'wipes' }

/**
 * A dead character stood up again (stage 4 Task 2): revived in a fight by `sourceId` (a Yggdrasil Leaf), or at the
 * party's next rest (`sourceId` is its own id there). `hp` and `sp` are what it has now.
 */
export type RevivedEvent = {
  kind: 'revived'
  atMs: number
  partyId: PartyId | null
  sourceId: string
  characterId: CharacterId
  hp: number
  sp: number
}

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
/**
 * `partyId`: the character's party at the moment of the level up (null: in none). Optional only so that events built
 * by hand elsewhere need not name it; `giveExp` always sets it (stage 4 Task 7: the away summary credits the party
 * the character was in when it levelled, however the time away is cut).
 */
export type LevelUpEvent = { kind: 'levelUp'; atMs: number; characterId: CharacterId; baseLevel: number; jobLevel: number; partyId?: PartyId | null }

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
  /** `bossDone` (stage 6 Task 3, bosses/hunt.ts): its boss hunt is over, back to the map it came from (or home). */
  reason: 'restock' | 'death' | 'toMap' | 'bossDone'
  /** Zeny taken for the Kafra teleports on the route (price times members); 0 on foot. */
  zeny: number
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

/** A build plan spent waiting points on a character: points per stat raised and levels per skill learned. */
export type PointsSpentEvent = {
  kind: 'pointsSpent'
  atMs: number
  characterId: CharacterId
  stats: Partial<Record<Stat, number>>
  skills: Record<number, number>
}

/**
 * The events below are the refine command's (stage 6 Task 1); `applyCommand` hands them back in
 * `CommandResult.events`, one per try, in order. A refine try succeeded: the piece is now at `level`.
 */
export type RefinedEvent = { kind: 'refined'; atMs: number; pieceId: ItemInstanceId; itemId: number; level: number }

/**
 * A refine try failed. What it cost depends on `tuning.refineFailure`: `destroyed` (the piece and the cards in it,
 * `lostCards`, are gone; it also came off whoever wore it), `downgraded` (one level lost) or `kept` (nothing lost but
 * the fee and the ore). `level` is the piece's refine level after the try (its old level when destroyed).
 */
export type RefineFailedEvent = {
  kind: 'refineFailed'
  atMs: number
  pieceId: ItemInstanceId
  itemId: number
  lostCards: number[]
  result: 'destroyed' | 'downgraded' | 'kept'
  level: number
}

/** An auto-sell rule sold `amount` of an item the moment it entered the storage, for `zeny` in all. */
export type AutoSoldEvent = { kind: 'autoSold'; atMs: number; itemId: number; amount: number; zeny: number }

/** The `slotCard` command (stage 6 Task 2) put card `cardItemId` into piece `pieceId` (an `itemId`), for good. */
export type CardSlottedEvent = { kind: 'cardSlotted'; atMs: number; pieceId: ItemInstanceId; itemId: number; cardItemId: number }

/**
 * The `openBoxes` command (stage 6 Task 7) opened `opened` boxes of item `itemId`; `items` is everything they gave,
 * by item id (a piece of equipment counts as 1), before any auto-sell rule sold some of it.
 */
export type BoxesOpenedEvent = { kind: 'boxesOpened'; atMs: number; itemId: number; opened: number; items: Record<number, number> }

/**
 * A job change was started by `startJobChange` or `rebirth` (stage 5 Task 14): its items and zeny are paid and the
 * character becomes `toJob` at `readyAtMs` (the same moment for a change with no wait). Handed back in
 * `CommandResult.events`.
 */
export type JobChangeStartedEvent = { kind: 'jobChangeStarted'; atMs: number; characterId: CharacterId; toJob: string; readyAtMs: number }

/** A character's job change is done: it is now `job`, at job level 1 (base level 1 too after Rebirth). */
export type JobChangedEvent = { kind: 'jobChanged'; atMs: number; characterId: CharacterId; job: string }

/**
 * A waiting job change was dropped when it fell due, because no row of the job change table leads from the
 * character's job to `toJob` (only a hand-edited save can hold one). The job is unchanged; nothing is paid back.
 */
export type JobChangeDroppedEvent = { kind: 'jobChangeDropped'; atMs: number; characterId: CharacterId; toJob: string }

/**
 * Owner 2026-12-11: a character whose job change wait ended (finished or dropped) is back in the party it left for
 * the wait (`JobChange.partyId`), wherever that party is now. Reported right after `jobChanged` or
 * `jobChangeDropped`, at the same moment. Joining a party in a fight loses nothing (owner rule 2026-11-30).
 */
export type JobChangeRejoinedEvent = { kind: 'jobChangeRejoined'; atMs: number; characterId: CharacterId; partyId: PartyId }

/**
 * Owner 2026-12-11: a character whose job change wait ended could not go back to the party it left for the wait:
 * that party no longer exists (`gone`: disbanded, or removed when its last member left) or is full (`full`: others
 * joined meanwhile, the place is not kept). It stays in no party. Reported right after `jobChanged` or
 * `jobChangeDropped`.
 */
export type JobChangeNotRejoinedEvent = {
  kind: 'jobChangeNotRejoined'
  atMs: number
  characterId: CharacterId
  partyId: PartyId
  reason: 'gone' | 'full'
}

/**
 * The events below are the MVP bosses' (stage 6 Task 3). A boss's respawn time came: it is alive again on its map.
 * `key` is its `GameState.bosses` key, `${map}:${mobId}`. Reported by `advance` at that exact moment, whatever the
 * watched parties.
 */
export type BossRespawnedEvent = { kind: 'bossRespawned'; atMs: number; key: string }

/** A party killed an MVP boss of a fixed spawn; its timer now runs. */
export type BossDefeatedEvent = { kind: 'bossDefeated'; atMs: number; key: string; partyId: PartyId }

/**
 * The MVP award of a boss kill: `exp` base exp (after the rates) and at most one MVP item, `itemId`, which went into
 * the shared storage (null when none of the MVP drops was rolled).
 */
export type MvpEvent = { kind: 'mvp'; atMs: number; characterId: CharacterId; mobId: number; exp: number; itemId: number | null }

export type StatusTickEvent = {kind:'statusTick';atMs:number;partyId:PartyId|null;id:string;status:string;damage:number;hp:number}
