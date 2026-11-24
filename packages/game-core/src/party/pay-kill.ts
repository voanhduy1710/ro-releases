import type { Mob } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Draft } from '../engine/draft.ts'
import { giveExp } from '../engine/grant-exp.ts'
import type { GameEvent } from '../fight/events.ts'
import type { Rng } from '../rng.ts'
import type { CharacterId, Party } from '../state/types.ts'
import { shareExp } from './exp-share.ts'
import { lootKill } from './loot.ts'

/** A character whose level rose while it was paid; `base` when its base level did (a full heal, pc.cpp:8277). */
export type LevelledUp = { id: CharacterId; base: boolean }

/**
 * Pays one kill at the moment the monster died, as the reference does in `mob_dead` (mob.cpp:2986-3229): the exp
 * is shared out among the members alive at that moment (`shareExp`, party/exp-share.ts) and handed out in the
 * party's order (`giveExp`: level ups, the build plan's spending, `exp`/`levelUp`/`pointsSpent` events at `atMs`),
 * then its drops are rolled once and go to the shared storage (`lootKill`, party/loot.ts). Returns the characters
 * whose level rose, so that a fight still going on can work their fighters out again.
 */
export function payKill(
  draft: Draft,
  data: GameData,
  rng: Rng,
  party: Party,
  mob: Mob,
  damageBy: Readonly<Record<CharacterId, number>>,
  tankedBy: Readonly<Record<CharacterId, number>>,
  living: readonly CharacterId[],
  atMs: number,
  events: GameEvent[] | null,
  expBonusPercent = 0
): LevelledUp[] {
  const shares = shareExp({ mob, damageBy, tankedBy, living, ...(expBonusPercent === 0 ? {} : { expBonusPercent }) }, party, draft.state, data)
  const order = [...party.members, ...Object.keys(shares).filter((id) => !party.members.includes(id))]
  const levelled: LevelledUp[] = []
  for (const id of order) {
    const share = shares[id]
    const before = draft.state.characters[id]
    if (share === undefined || before === undefined) continue
    giveExp(draft, data, id, share.base, share.job, atMs, events)
    const after = draft.state.characters[id]
    if (after === undefined) continue
    if (after.baseLevel !== before.baseLevel || after.jobLevel !== before.jobLevel) {
      levelled.push({ id, base: after.baseLevel !== before.baseLevel })
    }
  }
  lootKill(draft, data, rng, mob, party.id, atMs, events)
  return levelled
}
