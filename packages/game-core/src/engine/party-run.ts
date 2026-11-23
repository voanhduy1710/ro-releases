import type { GameData } from '../data/game-data.ts'
import type { GameEvent } from '../fight/events.ts'
import type { FightWorld } from '../fight/world.ts'
import type { Rng } from '../rng.ts'
import type { CharacterId, ExpPair, Party } from '../state/types.ts'
import type { Tally } from '../background/apply.ts'
import type { Draft } from './draft.ts'

/** One party that has something to do in a call of `advance`: its own copy, changed in place and stored at the end. */
export type PartyRun = {
  party: Party
  /** Game time of the next thing this party does: an action of its fight, the start of its next fight, a rest tick, an arrival. */
  dueAt: number
  /** Where its events go; null when nobody is listening to this party. */
  events: GameEvent[] | null
  /**
   * Stage 4 Task 6: set for a party advanced by measured rates (background/apply.ts); left out for a party worked
   * out blow by blow. Its `events` then only collects what the shared code reports, to be filtered into `out`.
   */
  background?: BackgroundRun
}

/** What a party nobody watches carries through one call (background/apply.ts). */
export type BackgroundRun = {
  /** Where its summary events go; null when nobody is listening. */
  out: GameEvent[] | null
  /** What was paid since the last `backgroundProgress` event; null when those events were not asked for. */
  tally: Tally | null
  /**
   * For the tally, while it finishes a fight blow by blow that was in progress when it went unwatched: what the fight
   * counted then (members' exp, monsters already dead, members already down). Null otherwise.
   */
  fight: { exp: Record<CharacterId, ExpPair>; deadMonsters: Set<string>; downMembers: Set<string> } | null
}

/** What every step of a call of `advance` works on. */
export type Run = { draft: Draft; data: GameData; rng: Rng; world: FightWorld }
