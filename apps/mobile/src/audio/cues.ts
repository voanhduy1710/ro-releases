import type { GameData, GameEvent } from '@ro-idle/game-core'
import type { CueName } from '../data/asset-lookup.ts'
import type { FeedEntry } from '../store/feed.ts'
import type { AwayReport } from '../store/game-store.ts'
import type { AudioPreferences } from './audio-settings.ts'

/**
 * Sound cues (phase 8, "Feel"): a short sound from the RO client when a character levels up, a card drops, the
 * party is wiped out or a job change is done. Pure rules here; the players are `cue-player.ts` (+ `.web.ts`) and the
 * hook that wires them to the store is `use-sound-cues.ts`.
 */

/** The cue an event plays, or null. Only a drop of a card item counts as a card drop. */
export function cueFor(event: GameEvent, data: GameData): CueName | null {
  switch (event.kind) {
    case 'levelUp':
      return 'levelUp'
    case 'drop':
      return data.item(event.itemId)?.type === 'Card' ? 'cardDrop' : null
    case 'partyWiped':
      return 'wipe'
    case 'jobChanged':
      return 'jobDone'
    default:
      return null
  }
}

/** The shortest time between two cues of the same kind. */
export const CUE_GAP_MS = 2000

/** Lets one cue of each kind through per `CUE_GAP_MS`, so a burst of events plays once. */
export class CueGate {
  private readonly last = new Map<CueName, number>()

  allow(cue: CueName, nowMs: number): boolean {
    const last = this.last.get(cue)
    if (last !== undefined && nowMs - last < CUE_GAP_MS && nowMs >= last) return false
    this.last.set(cue, nowMs)
    return true
  }
}

/** The slices of the game store the cues read. */
export interface CueStoreView {
  feed: readonly FeedEntry[]
  eventCount: number
  away: AwayReport | null
  data: GameData
}

export interface CueListenerDeps {
  /** Plays a cue at `volume` (0 to 1). May throw; the listener keeps quiet. */
  play(cue: CueName, volume: number): void
  /** A short buzz (the hook does this on Android only); asked for level up and job change only. */
  vibrate?(cue: CueName): void
  prefs(): AudioPreferences
  nowMs(): number
}

const catchingUp = (away: AwayReport | null): boolean => away !== null && !away.done

/**
 * Returns the function to call on every store change. It plays the cues of the feed events that arrived since the
 * last call, read by `seq` from the end of the feed (no re-scan). Events already there on the first call, events of
 * time away being made up, and the events of the update that ends it are skipped, so a return from hours away
 * plays nothing. With the Sound switch off nothing plays and nothing buzzes; the cues play at the music volume
 * whether the music itself is on or off.
 */
export function createCueListener(deps: CueListenerDeps): (view: CueStoreView) => void {
  const gate = new CueGate()
  let seen: number | null = null
  let wasCatchingUp = false

  return (view) => {
    const from = seen
    seen = view.eventCount
    const away = catchingUp(view.away)
    const endsCatchUp = wasCatchingUp && !away
    wasCatchingUp = away
    if (from === null || away || endsCatchUp || view.eventCount <= from) return

    const prefs = deps.prefs()
    const volume = prefs.musicVolume
    if (!prefs.sound || !(volume > 0)) return

    let first = view.feed.length
    while (first > 0 && view.feed[first - 1]!.seq > from) first--
    const now = deps.nowMs()
    for (let at = first; at < view.feed.length; at++) {
      const cue = cueFor(view.feed[at]!.event, view.data)
      if (cue === null || !gate.allow(cue, now)) continue
      try {
        deps.play(cue, volume)
        if (cue === 'levelUp' || cue === 'jobDone') deps.vibrate?.(cue)
      } catch {
        // A cue that cannot play is silence, never an error.
      }
    }
  }
}
