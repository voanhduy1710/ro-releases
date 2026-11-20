import type { GameEvent } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { FEED_LIMIT, appendFeed, type FeedEntry } from './feed.ts'

/** Event number `n` (1-based), told apart by its time. */
const event = (n: number): GameEvent => ({ kind: 'death', atMs: n, partyId: 'p1', id: 'm1' })
const events = (from: number, to: number): GameEvent[] => Array.from({ length: to - from + 1 }, (_, at) => event(from + at))

describe('appendFeed', () => {
  it('numbers the entries and keeps the event time', () => {
    const feed = appendFeed([], events(1, 3), 1)
    expect(feed.map((entry) => [entry.seq, entry.atMs])).toEqual([[1, 1], [2, 2], [3, 3]])
    expect(feed[0]?.event).toEqual(event(1))
  })

  it('gives the same feed back when nothing happened', () => {
    const feed = appendFeed([], events(1, 3), 1)
    expect(appendFeed(feed, [], 4)).toBe(feed)
  })

  it('after 250 events holds 200, the oldest being event 51', () => {
    let feed: readonly FeedEntry[] = []
    for (let n = 1; n <= 250; n++) feed = appendFeed(feed, [event(n)], n)
    expect(feed).toHaveLength(FEED_LIMIT)
    expect(feed[0]?.seq).toBe(51)
    expect(feed.at(-1)?.seq).toBe(250)
  })

  it('keeps only the newest 200 of one big batch, with their own numbers', () => {
    const feed = appendFeed(appendFeed([], events(1, 10), 1), events(11, 510), 11)
    expect(feed).toHaveLength(FEED_LIMIT)
    expect(feed[0]).toMatchObject({ seq: 311, atMs: 311 })
    expect(feed.at(-1)?.seq).toBe(510)
  })

  it('does not change the feed it was given', () => {
    const feed = appendFeed([], events(1, 2), 1)
    appendFeed(feed, events(3, 4), 3)
    expect(feed).toHaveLength(2)
  })
})
