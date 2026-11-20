import type { GameEvent } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { clockText, eventText } from './event-text.ts'

const data = getGameData()

describe('eventText', () => {
  it('names monsters and items', () => {
    expect(eventText({ kind: 'encounterStart', atMs: 0, partyId: 'p1', map: 'prt_fild08', monsters: [{ id: 'm1', mobId: 1002 }] }, data)).toBe(
      'meets Poring (m1)'
    )
    expect(eventText({ kind: 'drop', atMs: 0, partyId: 'p1', mobId: 1002, itemId: 909, amount: 1, pieceId: null }, data)).toBe(
      'Poring drops 1 × Jellopy'
    )
  })

  it('shows a kind it has no words for by its name, and does not throw', () => {
    const fromALaterVersion = { kind: 'bossAppeared', atMs: 5, partyId: 'p1' } as unknown as GameEvent
    expect(eventText(fromALaterVersion, data)).toBe('bossAppeared')
  })
})

describe('clockText', () => {
  it('writes minutes, seconds and tenths', () => {
    expect(clockText(0)).toBe('0:00.0')
    expect(clockText(61_250)).toBe('1:01.2')
    expect(clockText(3_600_000)).toBe('60:00.0')
  })
})
