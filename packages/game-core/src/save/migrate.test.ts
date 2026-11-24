import { describe, expect, it } from 'vitest'
import { createNewGame } from '../engine/new-game.ts'
import { CURRENT_SAVE_VERSION, migrate, migrations } from './migrate.ts'
import type { Migrations } from './migrate.ts'

describe('migrate', () => {
  it('writes version 4 today, with the steps from stage 2, stage 3 and stage 4 saves', () => {
    expect(CURRENT_SAVE_VERSION).toBe(4)
    expect(Object.keys(migrations)).toEqual(['1', '2', '3'])
    expect(createNewGame(1).version).toBe(CURRENT_SAVE_VERSION)
  })

  it('returns a save of the current version as it is', () => {
    const save = { version: CURRENT_SAVE_VERSION, anything: true }
    expect(migrate(save)).toEqual({ value: save })
  })

  it('runs the steps in order from the version of the save, and stamps each new version', () => {
    const seen: number[] = []
    const step = (letter: string) => (old: unknown) => {
      const save = old as { version: number; trail: string }
      seen.push(save.version)
      // The wrong version a step leaves behind is overwritten by the runner.
      return { ...save, trail: save.trail + letter, version: 999 }
    }
    const table: Migrations = { 0: step('a'), 1: step('b'), 2: step('c') }
    expect(migrate({ version: 1, trail: '' }, table, 3)).toEqual({ value: { version: 3, trail: 'bc' } })
    expect(seen).toEqual([1, 2])
    expect(migrate({ version: 0, trail: '' }, table, 3)).toEqual({ value: { version: 3, trail: 'abc' } })
    expect(migrate({ version: 0, trail: '' }, { 0: step('a'), 2: step('c') }, 3)).toEqual({
      error: 'invalid',
      detail: expect.stringMatching(/no migration from version 1/)
    })
  })

  it('treats a missing step as an error, not as a step to skip', () => {
    expect(migrate({ version: 0 })).toEqual({ error: 'invalid', detail: expect.stringMatching(/no migration from version 0/) })
  })

  it('refuses a save from a newer version', () => {
    const result = migrate({ version: CURRENT_SAVE_VERSION + 1 })
    expect(result).toEqual({ error: 'newerVersion', detail: expect.stringContaining(`version ${CURRENT_SAVE_VERSION + 1}`) })
  })

  it('refuses a save without a usable version number', () => {
    for (const raw of [null, 5, 'text', [], {}, { version: '1' }, { version: 1.5 }, { version: -1 }, { version: null }]) {
      expect(migrate(raw), JSON.stringify(raw)).toMatchObject({ error: 'invalid' })
    }
  })

  it('reports a step that throws or returns something that is not an object', () => {
    const throws: Migrations = { 0: () => { throw new Error('boom') } }
    expect(migrate({ version: 0 }, throws)).toEqual({ error: 'invalid', detail: expect.stringMatching(/version 0.*boom/) })
    expect(migrate({ version: 0 }, { 0: () => null })).toMatchObject({ error: 'invalid' })
    expect(migrate({ version: 0 }, { 0: () => [1] })).toMatchObject({ error: 'invalid' })
  })
})
