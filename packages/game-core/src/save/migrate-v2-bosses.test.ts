import { describe, expect, it } from 'vitest'
import { markBossKilled } from '../bosses/timers.ts'
import { loadTestData } from '../data/test-data.ts'
import { openDraft } from '../engine/draft.ts'
import { createNewGame } from '../engine/new-game.ts'
import { createRng } from '../rng.ts'
import { migrate } from './migrate.ts'
import { fromVersion2 } from './migrate-v2.ts'
import { parseSave, serializeSave } from './serialize.ts'
import { shapeProblem } from './validate.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'

const data = loadTestData()
const BAPHOMET = 'prt_maze03:1039'

describe('fromVersion2: boss timers (stage 6 Task 3)', () => {
  it('keeps the empty boss list every older save holds, and the migrated save passes the shape check', () => {
    const old: any = structuredClone(createNewGame(1))
    old.version = 2
    for (const character of Object.values(old.characters) as any[]) delete character.jobChange
    const migrated = migrate(old)
    expect('value' in migrated).toBe(true)
    const value = (migrated as { value: any }).value
    expect(value.bosses).toEqual({})
    expect(value.version).toBe(CURRENT_SAVE_VERSION)
    expect(shapeProblem(value)).toBeNull()
  })

  it('fills a placeholder entry (`{ respawnAtMs }`) into a full timer that keeps its time, without touching the input', () => {
    const old = { version: 2, parties: {}, bosses: { [BAPHOMET]: { respawnAtMs: 5000 } } }
    const copy = structuredClone(old)
    const migrated = fromVersion2(old) as { bosses: Record<string, unknown> }
    expect(migrated.bosses[BAPHOMET]).toEqual({
      map: 'prt_maze03',
      mobId: 1039,
      respawnAtMs: 5000,
      lastKilledAtMs: null,
      lastMvp: null,
      watched: false
    })
    expect(old).toEqual(copy)
  })

  it('leaves a bad key or a bad entry for the shape check to name', () => {
    const migrated = fromVersion2({ version: 2, parties: {}, bosses: { nokey: { respawnAtMs: 1 }, [BAPHOMET]: 7 } }) as { bosses: unknown }
    expect(migrated.bosses).toEqual({ nokey: { respawnAtMs: 1 }, [BAPHOMET]: 7 })
  })
})

describe('shape check of boss timers', () => {
  const timer = { map: 'prt_maze03', mobId: 1039, respawnAtMs: 7_201_000, lastKilledAtMs: 1000, lastMvp: 'c1', watched: true }
  const withBosses = (bosses: unknown): unknown => ({ ...structuredClone(createNewGame(1)), bosses })

  it('accepts a full timer, an alive one and none', () => {
    expect(shapeProblem(withBosses({ [BAPHOMET]: timer }))).toBeNull()
    expect(shapeProblem(withBosses({ [BAPHOMET]: { ...timer, respawnAtMs: null, lastKilledAtMs: null, lastMvp: null } }))).toBeNull()
    expect(shapeProblem(withBosses({}))).toBeNull()
  })

  it('names what is wrong', () => {
    expect(shapeProblem(withBosses({ prt_maze03: timer }))).toBe('bosses.prt_maze03: expected a key of the form map:mobId')
    expect(shapeProblem(withBosses({ 'prt_maze03:01039': timer }))).toBe('bosses.prt_maze03:01039: expected a key of the form map:mobId')
    expect(shapeProblem(withBosses({ 'prt_maze02:1039': timer }))).toBe('bosses.prt_maze02:1039.map: expected "prt_maze02", the map of its key')
    expect(shapeProblem(withBosses({ 'prt_maze03:1040': timer }))).toBe('bosses.prt_maze03:1040.mobId: expected 1040, the monster of its key')
    expect(shapeProblem(withBosses({ [BAPHOMET]: { ...timer, respawnAtMs: 1.5 } }))).toBe(
      `bosses.${BAPHOMET}.respawnAtMs: expected a whole number of 0 or more, or null`
    )
    expect(shapeProblem(withBosses({ [BAPHOMET]: { ...timer, respawnAtMs: -1 } }))).toBe(
      `bosses.${BAPHOMET}.respawnAtMs: expected a whole number of 0 or more, or null`
    )
    expect(shapeProblem(withBosses({ [BAPHOMET]: { ...timer, lastKilledAtMs: 'x' } }))).toBe(
      `bosses.${BAPHOMET}.lastKilledAtMs: expected a whole number of 0 or more, or null`
    )
    expect(shapeProblem(withBosses({ [BAPHOMET]: { ...timer, lastMvp: 3 } }))).toBe(`bosses.${BAPHOMET}.lastMvp: expected text or null`)
    expect(shapeProblem(withBosses({ [BAPHOMET]: { ...timer, watched: undefined } }))).toBe(`bosses.${BAPHOMET}.watched: expected true or false`)
    expect(shapeProblem(withBosses({ [BAPHOMET]: 5 }))).toBe(`bosses.${BAPHOMET}: expected an object`)
  })

  it('a killed boss survives a save and load unchanged', () => {
    const draft = openDraft(createNewGame(3))
    markBossKilled(draft, data, createRng(3), BAPHOMET, null, 0)
    const loaded = parseSave(serializeSave(draft.state))
    expect('state' in loaded && loaded.state.bosses).toEqual(draft.state.bosses)
  })
})
