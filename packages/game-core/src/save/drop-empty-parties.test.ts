import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createNewGame } from '../engine/new-game.ts'
import { applyCommand } from '../engine/commands.ts'
import { openDraft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playRoster as play } from '../engine/test-kit.ts'
import { leaveBackground } from '../background/apply.ts'
import { emptyBackground, zeroRates } from '../background/rates.ts'
import { createRng } from '../rng.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import type { GameState } from '../state/types.ts'
import { parseSave, serializeSave } from './serialize.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'

const data = loadTestData()
const make = (name: string) => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } }) as const

function earned(openChunk: boolean, zeny = 0.75): GameState {
  const state = play(createNewGame(7), data, make('Keep'), make('Delete'))
  const background = emptyBackground(123)
  background.carry.zeny = zeny
  background.unrolledKills = { 1002: 200, 1063: 50 }
  if (openChunk) {
    background.rates = { ...zeroRates(0, 1_000), zenyPerHour: -3_600 }
    background.chunk = { startMs: 0, endMs: 10_000, paidToMs: 2_000, wipeAtMs: null }
  }
  return deepFreeze({ ...state, account: { ...state.account, zeny: 100 }, clockMs: 2_000, parties: { ...state.parties, p2: { ...state.parties.p2!, background } } })
}

function normalAccount(state: GameState) {
  const draft = openDraft(state)
  const party = state.parties.p2!
  // A retained carry is paid by the normal next chunk's close; a zero-duration chunk advances no time.
  const background = party.background!
  const resumed = background.chunk !== null ? party : { ...party, background: { ...background, rates: zeroRates(state.clockMs, 1_000), chunk: { startMs: state.clockMs, endMs: state.clockMs, paidToMs: state.clockMs, wipeAtMs: null } } }
  leaveBackground({ draft, data, rng: createRng(state.rngState), world: worldOver(draft, data) }, resumed, state.clockMs, null, false)
  return draft.state.account
}

describe('empty party removal and v4 load normalization', () => {
  it('refuses an empty party still referenced by a character, preserving the original save', () => {
    const state = play(createNewGame(7), data, make('Keep'))
    const broken = deepFreeze({ ...state, parties: { p1: { ...state.parties.p1!, members: [] } } })
    expect(parseSave(serializeSave(broken), undefined, data)).toMatchObject({ error: 'invalid', detail: expect.stringContaining('still referenced') })
    expect(broken.characters.c1!.partyId).toBe('p1')
    expect(broken.account).toBe(state.account)
  })
  it.each([true, false])('settles rewards on last-member deletion exactly like normal background exit (open chunk: %s)', (open) => {
    const state = earned(open)
    const result = applyCommand(state, data, { kind: 'deleteCharacter', characterId: 'c2' })
    expect(result.error).toBeNull()
    expect(result.state.account).toEqual(normalAccount(state))
    expect(result.state.account.zeny).toBe(state.account.zeny + (open ? -1 : 0))
    expect(Object.values(result.state.account.storage.stacks).reduce((a, b) => a + b, 0)).toBeGreaterThan(0)
    expect(Object.keys(result.state.parties)).toEqual(['p1'])
    expect(state.parties.p2?.background?.unrolledKills).toEqual({ 1002: 200, 1063: 50 })
  })

  it.each([true, false])('settles old empty parties on load, keeps shared valuables, and is idempotent (open chunk: %s)', (open) => {
    const state = earned(open)
    const empty: GameState = { ...state, characters: { c1: state.characters.c1! }, parties: { ...state.parties, p2: { ...state.parties.p2!, members: [], bossOrder: { key: 'moc_fild17:1159', thenMap: null, auto: false } } } }
    const text = serializeSave(empty)
    const parsed = parseSave(text, undefined, data)
    if ('error' in parsed) throw new Error(parsed.detail)
    expect(parsed.state.version).toBe(CURRENT_SAVE_VERSION)
    expect(parsed.state.account).toEqual(normalAccount(state))
    expect(parsed.state.characters).toEqual(empty.characters)
    expect(Object.keys(parsed.state.parties)).toEqual(['p1'])
    expect(parsed.repairs).toHaveLength(1)
    expect(parseSave(serializeSave(parsed.state), undefined, data)).toEqual({ state: parsed.state })
    expect(parseSave(text)).toMatchObject({ error: 'invalid', detail: expect.stringContaining('game data is required') })
  })

  it('settles signed carry left by an old command, including a debt capped at the purse', () => {
    for (const zeny of [17.75, -17.75, -100_000]) {
      const state = earned(false, zeny)
      const empty = { ...state, characters: { c1: state.characters.c1! }, parties: { ...state.parties, p2: { ...state.parties.p2!, members: [] } } }
      const parsed = parseSave(serializeSave(empty), undefined, data)
      if ('error' in parsed) throw new Error(parsed.detail)
      // Normal exit rolls these same drops; the old no-chunk carry is additionally settled once.
      const expected = normalAccount(state)
      expect(parsed.state.account.storage).toEqual(expected.storage)
      expect(parsed.state.account.zeny).toBe(Math.max(0, state.account.zeny + Math.trunc(zeny)))
    }
  })
})
