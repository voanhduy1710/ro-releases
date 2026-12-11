import type { GameEvent } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import type { FeedEntry } from '../../store/feed.ts'
import { LOG_LIMIT, type LogNames, buildLog, clockText, feedText, minutesText } from './feed-text.ts'

const data = getGameData()
const names: LogNames = { character: (id) => (id === 'c1' ? 'Aldric' : id), map: (map) => (map === 'prt_fild08' ? 'Prontera Field 08' : map) }
const monsters = { m1: 1002 }
const text = (event: GameEvent) => feedText(event, data, monsters, names)

describe('feedText', () => {
  it('names the monster that died and the exp it gave', () => {
    expect(text({ kind: 'death', atMs: 0, partyId: 'p1', id: 'm1' })).toEqual({ text: 'Poring died', tone: 'bad' })
    expect(text({ kind: 'exp', atMs: 0, characterId: 'c1', base: 2, job: 1 })?.text).toBe('Base exp +2, job exp +1')
  })

  it('names a character that died', () => {
    expect(text({ kind: 'death', atMs: 0, partyId: 'p1', id: 'c1' })?.text).toBe('Aldric died')
  })

  it('writes exp lost, level ups, drops with their icon and potions used', () => {
    expect(text({ kind: 'expLoss', atMs: 0, characterId: 'c1', base: 12, job: 3 })?.text).toBe('Aldric lost 12 base exp and 3 job exp')
    expect(text({ kind: 'levelUp', atMs: 0, characterId: 'c1', baseLevel: 5, jobLevel: 2 })).toEqual({
      text: 'Aldric is now base level 5, job level 2',
      tone: 'good'
    })
    expect(text({ kind: 'drop', atMs: 0, partyId: 'p1', mobId: 1002, itemId: 909, amount: 1, pieceId: null })).toEqual({ text: 'Got Jellopy ×1', tone: 'good', itemId: 909 })
    expect(text({ kind: 'itemUsed', atMs: 0, partyId: 'p1', characterId: 'c1', itemId: 501, hpGained: 45, spGained: 0, hp: 1, sp: 1, left: 3 })).toEqual({
      text: 'Aldric used Red Potion',
      tone: 'normal',
      itemId: 501
    })
  })

  it('writes a trip with its time and a restock with its price', () => {
    expect(text({ kind: 'travelStarted', atMs: 1000, partyId: 'p1', from: 'prontera', route: ['prt_fild08'], to: 'map', arriveAtMs: 119_000, reason: 'toMap', zeny: 0 })?.text).toBe(
      'Travelling to Prontera Field 08 (1:58)'
    )
    expect(text({ kind: 'travelStarted', atMs: 0, partyId: 'p1', from: 'prt_fild08', route: ['prontera'], to: 'town', arriveAtMs: 120_000, reason: 'restock', zeny: 0 })?.text).toBe(
      'Travelling to town to restock (2:00)'
    )
    expect(text({ kind: 'restocked', atMs: 0, partyId: 'p1', town: 'prontera', bought: [{ characterId: 'c1', itemId: 501, fromStorage: 0, fromShop: 5 }], zenySpent: 250 })?.text).toBe(
      'Restocked in prontera for 250z'
    )
    expect(text({ kind: 'restockFailed', atMs: 0, partyId: 'p1', missing: [{ characterId: 'c1', itemId: 501 }] })?.tone).toBe('bad')
  })

  it('leaves out single blows and kinds it does not know', () => {
    expect(text({ kind: 'regen', atMs: 0, partyId: 'p1', characterId: 'c1', hpGained: 1, spGained: 1, hp: 1, sp: 1 })).toBeNull()
    expect(text({ kind: 'bossAppeared', atMs: 0 } as unknown as GameEvent)).toBeNull()
  })
})

describe('buildLog', () => {
  const entry = (seq: number, event: GameEvent): FeedEntry => ({ seq, atMs: event.atMs, event })

  it('turns m1 into the name from the last encounterStart, newest line first', () => {
    const log = buildLog(
      [
        entry(1, { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: 'prt_fild08', monsters: [{ id: 'm1', mobId: 1002 }] }),
        entry(2, { kind: 'death', atMs: 5, partyId: 'p1', id: 'm1' }),
        entry(3, { kind: 'exp', atMs: 5, characterId: 'c1', base: 2, job: 1 })
      ],
      data,
      names
    )
    expect(log.map((line) => line.text)).toEqual(['Base exp +2, job exp +1', 'Poring died'])
  })

  it('names a monster from the initial map when the feed holds no encounterStart (after a reload)', () => {
    const log = buildLog([entry(1, { kind: 'death', atMs: 5, partyId: 'p1', id: 'm1' })], data, names, { m1: 1002 })
    expect(log.map((line) => line.text)).toEqual(['Poring died'])
  })

  it('never prints a raw monster id when it cannot be named', () => {
    const log = buildLog([entry(1, { kind: 'death', atMs: 5, partyId: 'p1', id: 'm1' })], data, names)
    expect(log.map((line) => line.text)).toEqual(['A monster died'])
  })

  it('still names a character that died in the log', () => {
    const log = buildLog([entry(1, { kind: 'death', atMs: 5, partyId: 'p1', id: 'c1' })], data, names, { m1: 1002 })
    expect(log.map((line) => line.text)).toEqual(['Aldric died'])
  })

  it('keeps no more than the limit', () => {
    const feed = Array.from({ length: LOG_LIMIT + 10 }, (_, i) => entry(i + 1, { kind: 'exp', atMs: i, characterId: 'c1', base: i, job: 0 }))
    const log = buildLog(feed, data, names)
    expect(log).toHaveLength(LOG_LIMIT)
    expect(log[0]?.seq).toBe(LOG_LIMIT + 10)
  })
})

describe('minutesText', () => {
  it('writes m:ss', () => {
    expect(minutesText(0)).toBe('0:00')
    expect(minutesText(118_400)).toBe('1:58')
  })
})

describe('clockText', () => {
  it('writes the real local time the event happened as HH:MM', () => {
    const now = new Date(2026, 11, 11, 13, 10).getTime()
    expect(clockText(60_000, 300_000, now)).toBe('13:06')
    expect(clockText(300_000, 300_000, new Date(2026, 11, 11, 0, 7).getTime())).toBe('00:07')
  })
})
