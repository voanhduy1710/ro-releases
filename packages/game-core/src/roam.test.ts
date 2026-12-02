import { expect, it } from 'vitest'
import { loadTestData } from './data/test-data.ts'
import { addCharacter, debugGame, farmAt, play } from './engine/test-kit.ts'
import { advance } from './engine/advance.ts'
import { catchUp } from './background/catch-up.ts'
import { parseSave, serializeSave } from './save/serialize.ts'
const data = loadTestData()
function start() { return farmAt(addCharacter(debugGame(94), data, { job: 'Knight', baseLevel: 99, jobLevel: 50, gear: ['Claymore'], stats: { str: 80, dex: 30 } }).state, data, 'prt_fild08') }
it.each(['kills', 'minutes'] as const)('replays %s rotations identically across sliced catch-up, with normal travel', mode => {
  const s = play(start(), data, { kind: 'setRoam', partyId: 'p1', maps: ['prt_fild08', 'prt_fild07'], mode, every: mode === 'kills' ? 2 : 1 })
  const before = JSON.stringify(s)
  const whole = advance(s, data, 600_000, [])
  let sliced = s
  for (let i = 0; i < 600; i++) sliced = advance(sliced, data, 1000, []).state
  expect(sliced).toEqual(whole.state)
  expect(JSON.stringify(s)).toBe(before)
  expect(advance(s, data, 600_000).events.some(e => e.kind === 'travelStarted')).toBe(true)
  expect(catchUp(s, data, 600_000).summary.parties.p1!.kills).toBeGreaterThan(0)
  expect(parseSave(serializeSave(whole.state))).toEqual({ state: whole.state })
})
it('stopping keeps the current map and old v4 states have no default roam fields', () => {
  const old = start()
  expect(parseSave(serializeSave(old))).toEqual({ state: old })
  let s = play(old, data, { kind: 'setRoam', partyId: 'p1', maps: ['prt_fild08'], mode: 'kills', every: 1 })
  s = advance(s, data, 30_000, []).state
  s = play(s, data, { kind: 'stopRoam', partyId: 'p1' })
  expect(s.parties.p1!.targetMap).toBe('prt_fild08')
  expect(s.parties.p1!.roam!.active).toBe(false)
  const bad = structuredClone(s)
  bad.parties.p1!.roam!.every = 0
  expect(parseSave(serializeSave(bad))).toHaveProperty('error', 'invalid')
})
it('automatic map rotation does not reset a pre-existing wipe streak', () => {
  let s = play(start(), data, { kind: 'setRoam', partyId: 'p1', maps: ['prt_fild08', 'prt_fild07'], mode: 'kills', every: 1 })
  s = { ...s, parties: { ...s.parties, p1: { ...s.parties.p1!, wipeStreak: 2, wipeFreeFightMs: 0 } } }
  const done = advance(s, data, 30_000, []).state
  expect(done.parties.p1!.targetMap).toBe('prt_fild07')
  expect(done.parties.p1!.wipeStreak).toBe(2)
})
it('reports each automatic trip fee once in the away summary', () => {
  // Far-apart maps so the rotation pays Kafra fees; the purse change must equal earned minus spent.
  const rich = start(); rich.account.zeny = 1_000_000
  const s = play(rich, data, { kind: 'setRoam', partyId: 'p1', maps: ['prt_fild08', 'moc_fild17'], mode: 'kills', every: 3 })
  const done = catchUp(s, data, 1_800_000)
  const row = done.summary.parties.p1!
  expect(row.zenySpent).toBeGreaterThan(0)
  expect(done.state.account.zeny - s.account.zeny).toBe(row.zenyEarned - row.zenySpent)
})
it('a stopped roam goes back to the rate fast path, with the same result as never roaming', () => {
  const plain = start()
  const stopped = play(play(plain, data, { kind: 'setRoam', partyId: 'p1', maps: ['prt_fild08', 'prt_fild07'], mode: 'kills', every: 25 }), data, { kind: 'stopRoam', partyId: 'p1' })
  const done = catchUp(stopped, data, 3_600_000)
  expect(done.state.parties.p1!.background?.rates).not.toBeNull()
  expect(done.summary.parties.p1!.kills).toBe(catchUp(plain, data, 3_600_000).summary.parties.p1!.kills)
  let sliced = stopped
  for (let i = 0; i < 12; i++) sliced = catchUp(sliced, data, 300_000).state
  expect(sliced).toEqual(done.state)
})
