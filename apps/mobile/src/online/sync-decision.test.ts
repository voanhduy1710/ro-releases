import { applyCommand, createNewGame, type Command } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { saveSummary } from './save-summary.ts'
import { decideSync, type OnlineMeta, type SyncDecision, type SyncTrigger } from './sync-decision.ts'

const summary = { gameClockMs: 1000, characters: 1, totalBaseLevels: 5, zeny: 0 }
const meta = (revision: number, saveVersion = 8): OnlineMeta => ({
  revision,
  updatedAt: '2026-11-20T14:02:00Z',
  device: 'exe',
  appVersion: '1.0.0',
  saveVersion,
  summary
})
const APP = 8

type Row = { name: string; baseRevision: number | null; remote: OnlineMeta | null; expected: Record<SyncTrigger, SyncDecision> }
const rows: Row[] = [
  {
    name: 'no online save',
    baseRevision: 3,
    remote: null,
    expected: { start: 'nothing', auto: 'upload', manualSave: 'upload', manualLoad: 'nothing' }
  },
  {
    name: 'online revision = baseRevision',
    baseRevision: 3,
    remote: meta(3),
    expected: { start: 'nothing', auto: 'upload', manualSave: 'upload', manualLoad: 'download' }
  },
  {
    name: 'online revision differs',
    baseRevision: 3,
    remote: meta(4),
    expected: { start: 'offerDownload', auto: 'pauseAuto', manualSave: 'warnBeforeOverwrite', manualLoad: 'download' }
  },
  {
    name: 'online saveVersion is newer than the app',
    baseRevision: 3,
    remote: meta(3, APP + 1),
    expected: { start: 'blockedNewerFormat', auto: 'pauseAuto', manualSave: 'blockedNewerFormat', manualLoad: 'blockedNewerFormat' }
  }
]

describe('decideSync table', () => {
  for (const row of rows) {
    for (const trigger of ['start', 'auto', 'manualSave', 'manualLoad'] as const) {
      it(`${row.name} / ${trigger} → ${row.expected[trigger]}`, () => {
        expect(decideSync({ baseRevision: row.baseRevision, remote: row.remote, appSaveVersion: APP, trigger })).toBe(
          row.expected[trigger]
        )
      })
    }
  }

  it('a never-synced device with an online save counts as revision differs', () => {
    const decide = (trigger: SyncTrigger) => decideSync({ baseRevision: null, remote: meta(1), appSaveVersion: APP, trigger })
    expect(decide('start')).toBe('offerDownload')
    expect(decide('auto')).toBe('pauseAuto')
    expect(decide('manualSave')).toBe('warnBeforeOverwrite')
    expect(decide('manualLoad')).toBe('download')
  })

  it('a newer online format wins even when the revision matches', () => {
    expect(decideSync({ baseRevision: 3, remote: meta(3, APP + 1), appSaveVersion: APP, trigger: 'manualSave' })).toBe(
      'blockedNewerFormat'
    )
  })
})

describe('saveSummary', () => {
  it('sums two characters', () => {
    const data = getGameData()
    const create = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })
    let state = createNewGame(1)
    for (const name of ['Ann', 'Bob']) {
      const result = applyCommand(state, data, create(name))
      expect(result.error).toBeNull()
      state = result.state
      // Existing roster fixture: the owner now requires one base-level-30 character before another is created.
      if (name === 'Ann') state = { ...state, characters: { ...state.characters, c1: { ...state.characters.c1!, baseLevel: 30 } } }
    }
    const levels = Object.values(state.characters).map((character) => character.baseLevel)
    expect(saveSummary(state)).toEqual({
      gameClockMs: state.clockMs,
      characters: 2,
      totalBaseLevels: levels[0]! + levels[1]!,
      zeny: state.account.zeny
    })
  })

  it('an empty new game has no characters', () => {
    expect(saveSummary(createNewGame(1)).characters).toBe(0)
  })
})
