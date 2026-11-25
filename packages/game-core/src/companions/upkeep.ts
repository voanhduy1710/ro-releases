import type { GameData } from '../data/game-data.ts'
import { openDraft } from '../engine/draft.ts'
import type { GameEvent } from '../fight/events.ts'
import type { GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { homunculusOf, mercenaryOf, mercenaryOrderOf, petIdOf, petsOf } from './fields.ts'
import { homunculusActor, homunculusExchangeAt } from './homunculus.ts'
import { mercenaryActor, mercenaryExchangeAt } from './mercenary.ts'
import { petActor, petExchangeAt } from './pets.ts'
import type { UpkeepActor, UpkeepRun } from './upkeep-kit.ts'
import { dueTime } from './upkeep-kit.ts'

/**
 * Companion upkeep (stage 6 Task 4): hunger, feeding and intimacy of pets and homunculi, and the end and renewal
 * of mercenary contracts, for every character, for every tick due up to `toMs` (included); `fromMs` is the end of
 * the previous call (nothing is done when `toMs` is not after it).
 *
 * It is arithmetic over the interval, not a loop over seconds: every companion keeps the game time of its next
 * tick in the state (`nextHungerAtMs`, `contractEndsAtMs`, `retryAtMs`), runs of ticks that only lower hunger (or
 * that starve with no food anywhere and change nothing the owner gets) are counted at once, and only the ticks that
 * use something shared (food, zeny), change the owner's bonuses or raise an event are taken one by one, all
 * companions together in time order (ties: character id, then pet, homunculus, mercenary). So the result does not
 * depend on how time is sliced: 8 hours in one call equals 28,800 calls of one second.
 *
 * Nothing here can hold a party. Without food or zeny the upkeep stops quietly with one `upkeepStopped` event;
 * nobody runs away (`tuning.companionsCanLeave`). No character's HP is read: the engine feeds and renews, not the
 * owner. The clock is not moved; `advance` does that. At most `maxSteps` ticks per companion are worked out in one
 * call (`tuning.maxUpkeepEventsPerCall`; only a hand-edited save with absurd times gets there): the work then stops
 * cleanly with one `upkeepCapped` event, the companion's stored times stay where it stopped, and the next calls go
 * on from there, each tick at its own time.
 */
export function upkeep(
  state: GameState,
  data: GameData,
  fromMs: number,
  toMs: number,
  collectEvents = true,
  maxSteps: number = tuning.maxUpkeepEventsPerCall
): { state: GameState; events: GameEvent[] } {
  if (!(toMs > fromMs)) return { state, events: [] }
  const done = upkeepUpTo(state, data, toMs, collectEvents, maxSteps)
  return { state: done.state, events: done.events }
}

function upkeepUpTo(
  state: GameState,
  data: GameData,
  toMs: number,
  collectEvents: boolean,
  maxSteps: number
): { state: GameState; events: GameEvent[]; capped: boolean } {
  const events: GameEvent[] = []
  const actors = actorsOf(state)
  if (actors.length === 0) return { state, events, capped: false }
  const run: UpkeepRun = { draft: openDraft(state), data, toMs, events: collectEvents ? events : null }
  const budget: number[] = actors.map(() => maxSteps)
  const cappedOwners = new Set<string>()
  for (;;) {
    let first = -1
    let firstAt = Infinity
    for (const [index, entry] of actors.entries()) {
      if ((budget[index] ?? 0) <= 0) continue
      const at = entry.actor.dueAt(run)
      if (at <= toMs && at < firstAt) {
        first = index
        firstAt = at
      }
    }
    const entry = actors[first]
    if (entry === undefined) break
    entry.actor.step(run, firstAt)
    budget[first] = (budget[first] ?? 0) - 1
    const next = entry.actor.dueAt(run)
    // Out of budget with work left: it stops here, and the next call goes on from the stored time.
    if (budget[first] === 0 && next <= toMs) cappedOwners.add(entry.characterId)
    // A step always moves its companion's next tick later; one that did not (it cannot happen) stops that companion.
    if (!(next > firstAt)) budget[first] = 0
  }
  for (const characterId of [...cappedOwners].sort()) run.events?.push({ kind: 'upkeepCapped', atMs: toMs, characterId })
  return { state: run.draft.state, events, capped: cappedOwners.size > 0 }
}

/** The companions that have ticks, in the order ties are taken: by character id in plain string order ('c10' before 'c2'), then pet, homunculus, mercenary. */
function actorsOf(state: GameState): { characterId: string; actor: UpkeepActor }[] {
  const actors: { characterId: string; actor: UpkeepActor }[] = []
  const pets = petsOf(state)
  const petsSeen = new Set<string>()
  for (const id of Object.keys(state.characters).sort()) {
    const character = state.characters[id]
    if (character === undefined) continue
    const petId = petIdOf(character)
    // A pet named by two characters (only a damaged save) is kept by the first.
    if (petId !== null && Object.hasOwn(pets, petId) && !petsSeen.has(petId)) {
      petsSeen.add(petId)
      actors.push({ characterId: id, actor: petActor(id, petId) })
    }
    if (homunculusOf(character) !== null) actors.push({ characterId: id, actor: homunculusActor(id) })
    if (mercenaryOf(character) !== null || mercenaryOrderOf(character) !== null) actors.push({ characterId: id, actor: mercenaryActor(id) })
  }
  return actors
}

/**
 * The earliest stored companion time in the state, worked out directly from the characters (no list is built or
 * sorted): with `exchange` false, of any tick; with `exchange` true, of a tick that is not a plain one (see
 * `advanceAcrossUpkeep`). A pet named by two characters (only a damaged save) is looked at for both, which can only
 * make the answer earlier. Infinity when there is none.
 */
function earliest(state: GameState, data: GameData, exchange: boolean): number {
  const pets = petsOf(state)
  let next = Infinity
  for (const id in state.characters) {
    const character = state.characters[id]
    if (character === undefined) continue
    const petId = petIdOf(character)
    const pet = petId !== null && Object.hasOwn(pets, petId) ? pets[petId] : undefined
    if (pet !== undefined) next = Math.min(next, exchange ? petExchangeAt(pet, data) : dueTime(pet.nextHungerAtMs))
    const h = homunculusOf(character)
    if (h !== null && h.alive) next = Math.min(next, exchange ? homunculusExchangeAt(h, data) : dueTime(h.nextHungerAtMs))
    next = Math.min(next, mercenaryExchangeAt(character))
  }
  return next
}

/** Game time of the earliest companion tick in the state (its stored time, which may be already past in a hand-edited save); Infinity when there is none. */
export function nextUpkeepAt(state: GameState, data: GameData): number {
  return earliest(state, data, false)
}

/**
 * Game time of the earliest companion tick that exchanges something with the rest of the game (see
 * `advanceAcrossUpkeep`); Infinity when there is none. `advance` stops there when a party's step gave a companion a
 * new upkeep time (stage 6 Task 4).
 */
export function nextUpkeepExchangeAt(state: GameState, data: GameData): number {
  return earliest(state, data, true)
}

/** Whether some party can change anything by itself: it is in a fight, or fighting, resting, travelling or restocking. */
function partiesCanChange(state: GameState): boolean {
  for (const id in state.parties) {
    const party = state.parties[id]
    if (party === undefined) continue
    if (party.encounter !== null || (party.activity.kind !== 'idle' && party.activity.kind !== 'held')) return true
  }
  return false
}

let splits = 0

/** For tests: how many times `advanceAcrossUpkeep` stopped the parties to work out upkeep at a moment. */
export function upkeepSplits(): number {
  return splits
}

/** For tests: sets the count of `upkeepSplits` back to 0. */
export function resetUpkeepSplits(): void {
  splits = 0
}

/**
 * `advance` with the companion upkeep that falls due inside the step. The parties are stepped (`step`, with this
 * wrapper switched off) and `upkeep` is called over whole spans; the step is split only at the moments when upkeep
 * exchanges something with the rest of the game, so that such a tick reads and changes the state as it is at its
 * moment, however time is sliced:
 *
 * - A tick that is not plain: a feeding or a try at one (it takes food from what the owner carries or from the
 *   storage, which fights, drops, auto-sell and restocking also change), a contract end, renewal or retry (zeny),
 *   and a change of a pet's intimacy (a feeding, or a starving tick), which may change the owner's bonuses so that
 *   the fighter in a live fight is worked out again at that moment. Plain hunger ticks (hunger falling, above the
 *   feeding point) never split the step: `upkeep` counts them at once, after the parties.
 * - The rule for a starving companion: it is fed at its first hunger tick at which food exists. While a party can
 *   change something (it is in a fight, fighting, resting - a rest ends by itself -, travelling or restocking), food
 *   may arrive at any time, so each such tick is a split point. When every party is idle or held, nothing outside
 *   upkeep changes until the end of the step, so one `upkeep` call covers the rest of it (and every tick in it,
 *   feedings included, is worked out there in time order).
 *
 * At a split point the parties' actions at that moment come first. Null when no companion tick falls due before
 * `untilMs`, so the caller goes on as before.
 */
export function advanceAcrossUpkeep(
  state: GameState,
  data: GameData,
  untilMs: number,
  collectEvents: boolean,
  step: (state: GameState, dtMs: number) => { state: GameState; events: GameEvent[] }
): { state: GameState; events: GameEvent[] } | null {
  if (!(nextUpkeepAt(state, data) <= untilMs)) return null
  const events: GameEvent[] = []
  let current = state
  let capped = false
  // Each turn works out every tick due up to its moment, which moves every next exchange past it, or stops on the cap.
  while (partiesCanChange(current)) {
    const at = earliest(current, data, true)
    if (!(at <= untilMs)) break
    const target = Math.max(at, current.clockMs)
    if (target > current.clockMs) {
      const stepped = step(current, target - current.clockMs)
      current = stepped.state
      events.push(...stepped.events)
    }
    splits++
    const kept = upkeepUpTo(current, data, target, collectEvents, tuning.maxUpkeepEventsPerCall)
    current = kept.state
    events.push(...kept.events)
    if (kept.capped) {
      capped = true
      break
    }
  }
  if (untilMs > current.clockMs) {
    const stepped = step(current, untilMs - current.clockMs)
    current = stepped.state
    events.push(...stepped.events)
  }
  if (!capped) {
    const kept = upkeepUpTo(current, data, untilMs, collectEvents, tuning.maxUpkeepEventsPerCall)
    current = kept.state
    events.push(...kept.events)
  }
  return { state: current, events }
}
