import { spendByPlan, spentNothing } from '../character/build-plan.ts'
import { gainExp } from '../character/exp.ts'
import type { GameData } from '../data/game-data.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import type { GameEvent } from '../fight/events.ts'
import type { CharacterId, GameState } from '../state/types.ts'
import { openDraft, putCharacter } from './draft.ts'
import type { Draft } from './draft.ts'
import { playerFighter } from './fighter.ts'

/**
 * Gives exp to a character inside a draft and runs the level ups: stat and skill points, and on a base level up
 * HP and SP go to the new maximum, as in the reference. Reports an `exp` event and, if a level rose, a `levelUp`
 * event to `events` (null: nobody is listening). The amounts are final: rates were applied by the caller.
 */
export function giveExp(
  draft: Draft,
  data: GameData,
  characterId: CharacterId,
  base: number,
  job: number,
  atMs: number,
  events: GameEvent[] | null
): void {
  const character = draft.state.characters[characterId]
  if (character === undefined || (base <= 0 && job <= 0)) return

  const gained = gainExp(character, base, job, data)
  let after = gained.character
  const levelled = gained.levelsGained.base > 0 || gained.levelsGained.job > 0
  // The build plan spends the new points right away (design 6.1), here so that watched fights and background code share it.
  const planned = levelled ? spendByPlan(after, data) : null
  if (planned !== null) after = planned.character
  if (gained.restoreHpSp) after = withFullHpSp(after, playerFighter(after, draft.state, data))
  putCharacter(draft, after)

  events?.push({ kind: 'exp', atMs, characterId, base, job })
  if (levelled) {
    events?.push({ kind: 'levelUp', atMs, characterId, baseLevel: after.baseLevel, jobLevel: after.jobLevel, partyId: after.partyId })
    if (planned !== null && !spentNothing(planned.spent)) {
      events?.push({ kind: 'pointsSpent', atMs, characterId, stats: planned.spent.stats, skills: planned.spent.skills })
    }
  }
}

/**
 * Gives base and job exp to one character and runs the level ups. `advance` uses the same rule for kills; stage
 * 4 calls this with shared amounts. The state given is not changed. `atMs` is the time written on the events;
 * left out, it is the state's clock. An unknown character gets nothing.
 */
export function grantExp(
  state: GameState,
  data: GameData,
  characterId: CharacterId,
  base: number,
  job: number,
  atMs: number = state.clockMs
): { state: GameState; events: GameEvent[] } {
  const draft = openDraft(state)
  const events: GameEvent[] = []
  giveExp(draft, data, characterId, base, job, atMs, events)
  return { state: events.length === 0 ? state : draft.state, events }
}
