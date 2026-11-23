import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, play } from '../engine/test-kit.ts'
import type { GameState } from '../state/types.ts'
import { packText } from './pack.ts'
import { parseSave, serializeSave } from './serialize.ts'

const data = loadTestData()

/** A two-member party in the middle of its first fight, as plain JSON to edit. */
function midFight(): GameState {
  let state = debugGame()
  for (const build of [KNIGHT, { ...KNIGHT, name: 'Second' }]) {
    const added = addCharacter(state, data, build)
    state = added.state
    if (added.id !== 'c1') state = play(state, data, { kind: 'assignToParty', characterId: added.id, partyId: 'p1' })
  }
  state = farmAt(state, data, 'prt_fild08')
  for (let at = 0; state.parties.p1?.encounter === null && at < 60_000; at += 500) state = advance(state, data, 500).state
  if (state.parties.p1?.encounter === null) throw new Error('no fight began')
  return state
}

type Json = Record<string, any>
const edited = (state: GameState, change: (monster: Json, encounter: Json) => void): ReturnType<typeof parseSave> => {
  const raw = JSON.parse(JSON.stringify(state)) as Json
  const encounter = raw.parties.p1.encounter as Json
  change(encounter.monsters[0] as Json, encounter)
  return parseSave(packText(JSON.stringify(raw)))
}
const invalid = (path: string) => ({ error: 'invalid', detail: expect.stringContaining(path) })

describe('Review fix 6: the optional fields of a fight are checked on load', () => {
  const state = midFight()

  it('reads back a fight with the fields, and an old fight without them', () => {
    expect(edited(state, (m) => Object.assign(m, { targetId: 'c1', provokedBy: 'c2', approach: { fromMs: 100, cells: 2.5 } }))).not.toHaveProperty('error')
    expect(edited(state, (m) => (m.targetId = null))).not.toHaveProperty('error')
    expect(edited(state, (_, e) => (e.livingAtKill = { m1: ['c1', 'c2'], m2: [] }))).not.toHaveProperty('error')
    const old = edited(state, (m, e) => {
      delete m.targetId
      delete m.provokedBy
      delete m.approach
      delete e.livingAtKill
    })
    expect(old).not.toHaveProperty('error')
    const again = parseSave(serializeSave(state))
    expect(again).toEqual({ state })
  })

  it('refuses a monster target that is neither text nor null, and a provoker that is not text', () => {
    const at = 'parties.p1.encounter.monsters[0]'
    expect(edited(state, (m) => (m.targetId = 5))).toEqual(invalid(`${at}.targetId`))
    expect(edited(state, (m) => (m.targetId = ['c1']))).toEqual(invalid(`${at}.targetId`))
    expect(edited(state, (m) => (m.provokedBy = null))).toEqual(invalid(`${at}.provokedBy`))
  })

  it('refuses an approach without its numbers, or with a negative, fractional or endless time', () => {
    const at = 'parties.p1.encounter.monsters[0].approach'
    expect(edited(state, (m) => (m.approach = {}))).toEqual(invalid(`${at}.fromMs`))
    expect(edited(state, (m) => (m.approach = []))).toEqual(invalid(at))
    expect(edited(state, (m) => (m.approach = { fromMs: -1, cells: 1 }))).toEqual(invalid(`${at}.fromMs`))
    expect(edited(state, (m) => (m.approach = { fromMs: 1.5, cells: 1 }))).toEqual(invalid(`${at}.fromMs`))
    expect(edited(state, (m) => (m.approach = { fromMs: 0, cells: -1 }))).toEqual(invalid(`${at}.cells`))
    expect(edited(state, (m) => (m.approach = { fromMs: 0, cells: '3' }))).toEqual(invalid(`${at}.cells`))
  })

  it('refuses a record of the members alive at a kill that is not lists of text', () => {
    const at = 'parties.p1.encounter.livingAtKill'
    expect(edited(state, (_, e) => (e.livingAtKill = 'm1'))).toEqual(invalid(at))
    expect(edited(state, (_, e) => (e.livingAtKill = ['c1']))).toEqual(invalid(at))
    expect(edited(state, (_, e) => (e.livingAtKill = { m1: 'c1' }))).toEqual(invalid(`${at}.m1`))
    expect(edited(state, (_, e) => (e.livingAtKill = { m1: ['c1', 2] }))).toEqual(invalid(`${at}.m1[1]`))
  })
})
