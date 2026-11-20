import type { GameEvent } from '@ro-idle/game-core'

/** How many events the feed keeps. Events are for animation and the log; the state holds everything that lasts. */
export const FEED_LIMIT = 200

/**
 * One event of the watched party. `seq` counts up by one for every event ever put in the feed, so a screen can
 * remember the last one it has shown and use it as a list key. `atMs` is the event's game time.
 */
export type FeedEntry = { seq: number; atMs: number; event: GameEvent }

/**
 * The feed with new events added at the end and the oldest dropped beyond `FEED_LIMIT`. `firstSeq` is the `seq`
 * of the first new event. With no new events the very same feed comes back, so nothing that reads it re-renders.
 */
export function appendFeed(feed: readonly FeedEntry[], events: readonly GameEvent[], firstSeq: number): readonly FeedEntry[] {
  if (events.length === 0) return feed
  const added = events.map((event, at): FeedEntry => ({ seq: firstSeq + at, atMs: event.atMs, event }))
  const keptOld = Math.max(0, FEED_LIMIT - added.length)
  return [...(keptOld > 0 ? feed.slice(-keptOld) : []), ...added.slice(-FEED_LIMIT)]
}
