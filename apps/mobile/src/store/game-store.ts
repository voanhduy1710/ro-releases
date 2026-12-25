import {
  advance as coreAdvance,
  applyCommand as coreApplyCommand,
  createNewGame,
  emptyCatchUpSummary,
  stepCatchUp,
  type CatchUpSummary,
  type Command,
  type CommandError,
  type GameData,
  type GameEvent,
  type GameState,
  type PartyId
} from '@ro-idle/game-core'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { appendFeed, type FeedEntry } from './feed.ts'
import { addLive, startLive, type LiveWindow } from './live-earnings.ts'

/** What the player is told after time away: how long it was, how much of it has been worked out so far. */
export type AwayReport = { awayMs: number; coveredMs: number; done: boolean }

/**
 * Everything the screens read and the only ways to change it. Screens read slices through `useGame` and send
 * `Command`s through `dispatch`; they hold no game rules.
 */
export interface GameStore {
  commandNotices?: readonly string[]
  state: GameState
  data: GameData
  /** The newest events of the watched party, oldest first. Other parties report no events at all. */
  feed: readonly FeedEntry[]
  /** Events ever put in the feed; the next entry's `seq` is this plus one. */
  eventCount: number
  /**
   * Phase 2 fix 1: the watched party's earnings window, fed from the same stepped events as the feed (the engine
   * forgets a watched party's background rates). Null while no party is watched; emptied whenever game time passes
   * without events (time away, a hidden page), when another party is watched or another game is loaded.
   */
  live: LiveWindow | null
  /** The party whose fight is on screen; null while the account has no party. */
  watchPartyId: PartyId | null
  /** Set while time away is being made up and until the player closes the notice. */
  away: AwayReport | null
  /**
   * What every party did in the time away made up so far (stage 4 Task 7), for the away dialog; null when no time
   * away is being reported. Filled by `catchUpSkip`, emptied when the notice is closed.
   */
  awaySummary: CatchUpSummary | null
  /** Applies a player action now. Returns why it was refused, or null; a refused command changes nothing. */
  dispatch(command: Command): CommandError | null
  /** Plays `realDtMs` of real time with events for the watched party. Fractions of a millisecond are carried over. */
  step(realDtMs: number): void
  /** Plays whole milliseconds of game time without events: for making up time away. */
  skip(gameMs: number): void
  /**
   * Stage 7: plays whole milliseconds with nobody watched (every party by rates) and returns the summary events
   * (`partyHeld`, `restockFailed`, …). The web build calls it once a second while the page is hidden (a minimised
   * exe keeps playing). The feed is left as it was.
   */
  stepUnwatched(gameMs: number): readonly GameEvent[]
  /**
   * The same as `skip` (the engine's `stepCatchUp` is `advance` with nobody watched: the very same state), and adds
   * what the parties did to `awaySummary`. Used by the app's away path.
   */
  catchUpSkip(gameMs: number): void
  /** Starts an empty `awaySummary` for a new time away. */
  beginAwaySummary(): void
  /** Chooses the party to watch and empties the feed, which belonged to the party watched before. */
  watch(partyId: PartyId | null): void
  /** Swaps in another game (a loaded save, a new game) and empties the feed. */
  replaceState(state: GameState): void
  /** Empties the feed: after time away its events no longer lead up to what the state shows. */
  clearFeed(): void
  setAway(away: AwayReport | null): void
}

/** The two engine calls the store makes; tests pass their own to see what the store hands them. */
export interface Engine {
  advance: typeof coreAdvance
  applyCommand: typeof coreApplyCommand
}

/** The watched party if it still exists, otherwise the account's first party, otherwise none. */
function watchedIn(state: GameState, wanted: PartyId | null): PartyId | null {
  if (wanted !== null && (state.parties[wanted]?.members.length ?? 0) > 0) return wanted
  return Object.keys(state.parties).filter((id) => state.parties[id]!.members.length > 0).sort()[0] ?? null
}

/**
 * Makes the store around a new game. `seed` starts the game's random source (the app passes the wall clock).
 * The engine never runs inside itself: `dispatch`, `step` and `skip` each finish before the next begins, so a
 * command always lands between two steps.
 */
export function createGameStore(
  data: GameData,
  seed: number,
  engine: Engine = { advance: coreAdvance, applyCommand: coreApplyCommand }
): StoreApi<GameStore> {
  // The part of a millisecond the last frame left over; `advance` takes whole milliseconds.
  let carryMs = 0
  // The watched party a command removed (a character alone in its party left for a job change), so the watch fell
  // back to another one. When the game makes that party again (the change is done), it is watched again. Forgotten
  // as soon as the player chooses a party to watch.
  let fellBackFrom: PartyId | null = null

  // The player chose to watch nobody (`watch(null)`): that is not overridden by the fallback below.
  let watchingNone = false

  /**
   * The watch after a step: back to the party it fell back from once that party is there again with members, and
   * otherwise (nothing watched, or the watched party gone or empty, and no explicit choice of nobody) the first
   * populated party, so a game loaded while its only party was away for a job change watches it again later.
   */
  const watchBack = (state: GameState, watching: PartyId | null): { watchPartyId: PartyId; feed: FeedEntry[] } | null => {
    let id: PartyId | null = null
    if (fellBackFrom !== null && (state.parties[fellBackFrom]?.members.length ?? 0) > 0) {
      id = fellBackFrom
      fellBackFrom = null
    } else if (!watchingNone && (watching === null || (state.parties[watching]?.members.length ?? 0) === 0)) {
      id = watchedIn(state, null)
    }
    return id === null || id === watching ? null : { watchPartyId: id, feed: [] }
  }

  return createStore<GameStore>()((set, get) => ({
    state: createNewGame(seed),
    data,
    feed: [],
    eventCount: 0,
    live: null,
    watchPartyId: null,
    away: null,
    awaySummary: null,

    dispatch(command) {
      const before = get()
      const result = engine.applyCommand(before.state, data, command)
      if (result.error !== null) return result.error
      const watchPartyId = watchedIn(result.state, before.watchPartyId)
      if (before.watchPartyId !== null && watchPartyId !== before.watchPartyId) fellBackFrom = before.watchPartyId
      // A new farming map (or another party watched): what was measured belongs to the old one.
      const moved = watchPartyId !== before.watchPartyId || (watchPartyId !== null && before.state.parties[watchPartyId]?.targetMap !== result.state.parties[watchPartyId]?.targetMap)
      set({
        state: result.state,
        commandNotices: result.notices ?? [],
        watchPartyId,
        ...(watchPartyId !== before.watchPartyId && { feed: [] }),
        ...(moved && { live: null })
      })
      return null
    },

    step(realDtMs) {
      if (!(realDtMs > 0)) return
      const total = carryMs + realDtMs
      const whole = Math.floor(total)
      carryMs = total - whole
      if (whole === 0) return
      const before = get()
      const watch = before.watchPartyId === null ? [] : [before.watchPartyId]
      const { state, events } = engine.advance(before.state, data, whole, watch)
      const watched = before.watchPartyId
      let live: LiveWindow | null = null
      if (watched !== null) {
        const from = before.live !== null && before.live.partyId === watched ? before.live : startLive(watched, before.state.clockMs)
        live = addLive(from, events, state.parties[watched]?.members ?? [], state.clockMs)
      }
      const back = watchBack(state, before.watchPartyId)
      set({
        state,
        feed: appendFeed(before.feed, events, before.eventCount + 1),
        eventCount: before.eventCount + events.length,
        // The party watched again (watchBack) starts a new earnings window.
        ...(back === null ? { live } : { live: null, ...back })
      })
    },

    skip(gameMs) {
      const whole = Math.floor(gameMs)
      if (!(whole > 0)) return
      const state = engine.advance(get().state, data, whole, [], { collectEvents: false }).state
      set({ state, live: null, ...watchBack(state, get().watchPartyId) })
    },

    stepUnwatched(gameMs) {
      const whole = Math.floor(gameMs)
      if (!(whole > 0)) return []
      const { state, events } = engine.advance(get().state, data, whole, [])
      set({ state, live: null, ...watchBack(state, get().watchPartyId) })
      return events
    },

    catchUpSkip(gameMs) {
      const whole = Math.floor(gameMs)
      if (!(whole > 0)) return
      const before = get()
      const summary = before.awaySummary ?? emptyCatchUpSummary(before.state, 0)
      const run = stepCatchUp({ state: before.state, summary, doneMs: 0, totalMs: whole }, data, whole)
      set({ state: run.state, awaySummary: { ...run.summary, elapsedMs: summary.elapsedMs + whole }, live: null, ...watchBack(run.state, before.watchPartyId) })
    },

    beginAwaySummary() {
      set({ awaySummary: emptyCatchUpSummary(get().state, 0) })
    },

    watch(partyId) {
      fellBackFrom = null
      watchingNone = partyId === null
      const wanted = partyId === null ? null : watchedIn(get().state, partyId)
      if (wanted === get().watchPartyId) return
      set({ watchPartyId: wanted, feed: [], live: null })
    },

    replaceState(state) {
      carryMs = 0
      fellBackFrom = null
      watchingNone = false
      set({ state, feed: [], live: null, watchPartyId: watchedIn(state, get().watchPartyId) })
    },

    clearFeed() {
      // Always a new empty feed, also when it is empty already (the app opened after time away): the scene follows the
      // feed, and only a new one tells it that the fight it still shows is over.
      set({ feed: [], live: null })
    },

    setAway(away) {
      set(away === null ? { away, awaySummary: null } : { away })
    }
  }))
}
