import type { CharacterId } from '../state/types.ts'
import type { UpkeepStopReason } from './types.ts'

/** The companions' events (stage 6 Tasks 4, 4b, 5, 6); part of `GameEvent`. */
export type CompanionEvent =
  | UpkeepStoppedEvent
  | UpkeepCappedEvent
  | TameTriedEvent
  | PetLoyalEvent
  | MercenaryHiredEvent
  | MercenaryLeftEvent
  | HomunculusExpEvent

/**
 * Stage 6 Task 5: the homunculus of `characterId` got `exp` base exp from a kill it had damaged (mob.cpp:3205-3206);
 * `level` is its level after it.
 */
export type HomunculusExpEvent = { kind: 'homunculusExp'; atMs: number; characterId: CharacterId; exp: number; level: number }

/**
 * A companion's upkeep stopped quietly: nothing is fed or hired, nothing is lost, no party waits for it. Raised
 * once; not again until the upkeep has run again (a feeding or a hire went through).
 */
export type UpkeepStoppedEvent = {
  kind: 'upkeepStopped'
  atMs: number
  characterId: CharacterId
  companion: 'pet' | 'homunculus' | 'mercenary'
  reason: UpkeepStopReason
}

/**
 * A warning: one `upkeep` call reached its most work for one of the character's companions (only a hand-edited save
 * with absurd times gets there). The work stopped cleanly where it was; the next calls go on from there.
 */
export type UpkeepCappedEvent = { kind: 'upkeepCapped'; atMs: number; characterId: CharacterId }

/** A taming item was used on `mobId`; on success the new pet is `petId` (null on failure). */
export type TameTriedEvent = { kind: 'tameTried'; atMs: number; mobId: number; success: boolean; petId: string | null }

/** A pet's intimacy reached loyal (910, `PET_INTIMATE_LOYAL`, pet.hpp:81) from below. */
export type PetLoyalEvent = { kind: 'petLoyal'; atMs: number; petId: string }

/** A mercenary was hired, by `hireMercenary` or by a renewal; `fee` zeny (and `loyaltyCost` loyalty) were paid. */
export type MercenaryHiredEvent = {
  kind: 'mercenaryHired'
  atMs: number
  characterId: CharacterId
  mercId: number
  contractEndsAtMs: number
  fee: number
  loyaltyCost: number
}

/** A mercenary left: its contract ended (+1 loyalty), it was dismissed, or it died (−1 loyalty). */
export type MercenaryLeftEvent = {
  kind: 'mercenaryLeft'
  atMs: number
  characterId: CharacterId
  mercId: number
  reason: 'contractEnded' | 'dismissed' | 'died'
}
