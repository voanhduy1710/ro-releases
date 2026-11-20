import type { GameData } from '../data/game-data.ts'
import type { GameEvent } from '../fight/events.ts'
import type { FightWorld } from '../fight/world.ts'
import type { Rng } from '../rng.ts'
import type { Party } from '../state/types.ts'
import type { Draft } from './draft.ts'

/** One party that has something to do in a call of `advance`: its own copy, changed in place and stored at the end. */
export type PartyRun = {
  party: Party
  /** Game time of the next thing this party does: an action of its fight, the start of its next fight, a rest tick, an arrival. */
  dueAt: number
  /** Where its events go; null when nobody is listening to this party. */
  events: GameEvent[] | null
}

/** What every step of a call of `advance` works on. */
export type Run = { draft: Draft; data: GameData; rng: Rng; world: FightWorld }
