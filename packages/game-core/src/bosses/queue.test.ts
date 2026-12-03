import { expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { addCharacter, debugGame, farmAt, play } from '../engine/test-kit.ts'
import { advance } from '../engine/advance.ts'
import { catchUp } from '../background/catch-up.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { applyCommand } from '../engine/commands.ts'
import { bossSpawns } from './timers.ts'
import type { BossList } from './queue-types.ts'
const real = loadTestData()
const mob = real.mob(1159)!
const data = { ...real, mob: (id: number) => id === 1159 ? { ...mob, hp: 1, attackMin: 1, attackMax: 1 } : real.mob(id) }
const key = 'moc_fild17:1159'
const list: BossList = { name: 'Run', loop: false, entries: [{ key, repeats: 2 }] }
function start() {
  return farmAt(addCharacter(debugGame(19), data, { job: 'Knight', baseLevel: 99, jobLevel: 50, stats: { str: 80, agi: 20, vit: 80, dex: 30 }, gear: ['Claymore'] }).state, data, 'moc_fild17')
}
it('kills once and waits for its repeat without inventing another reward', () => {
  const s = play(start(), data, { kind: 'setBossQueue', partyId: 'p1', list })
  const whole = advance(s, data, 120_000, [])
  expect(whole.events.filter(e => e.kind === 'bossDefeated')).toHaveLength(1)
  expect(whole.state.parties.p1?.bossQueue?.active).toBe(true)
  expect(whole.state.parties.p1?.bossQueue?.remaining).toBe(1)
  expect(whole.state.parties.p1?.bossQueue?.waitUntilMs).toBe(whole.state.bosses[key]?.respawnAtMs)
  expect(whole.state.parties.p1?.bossOrder).toBeNull()
  let sliced = s
  for (let i = 0; i < 120; i++) sliced = advance(sliced, data, 1000, []).state
  expect(sliced).toEqual(whole.state)
})
it.each([false, true])('waits in place for a blocked queue (loop %s) and Stop ends the wait immediately', (loop) => {
  let s = start()
  const spawn = bossSpawns(data).get(key)!
  s = { ...s, bosses: { [key]: { map: spawn.map, mobId: spawn.mobId, respawnAtMs: 999999, lastKilledAtMs: 0, lastMvp: null, watched: false } } }
  s = play(s, data, { kind: 'setBossQueue', partyId: 'p1', list: { ...list, loop } })
  expect(s.parties.p1?.bossQueue?.active).toBe(true)
  expect(s.parties.p1?.bossQueue?.waitUntilMs).toBe(999999)
  expect(s.parties.p1?.location).toBe('moc_fild17')
  expect(parseSave(serializeSave(s))).toEqual({ state: s })
  const bad = structuredClone(s)
  bad.parties.p1!.bossQueue!.waitUntilMs = -1
  expect(parseSave(serializeSave(bad))).toHaveProperty('error', 'invalid')
  expect(advance(s, data, 999998, []).state.parties.p1?.encounter).toBeNull()
  const stopped = play(s, data, { kind: 'setBossQueue', partyId: 'p1', list: { ...list, entries: [] } })
  expect(stopped.parties.p1?.bossQueue?.active).toBe(false)
  expect(stopped.parties.p1?.bossQueue?.waitUntilMs).toBeUndefined()
})

it('waits for the earliest cooldown, keeps queue order on ties, and resumes at that game time', () => {
  const second = 'prt_maze03:1039'
  let s = start()
  const bosses = { ...s.bosses }
  for (const [k, at] of [[key, 120_000], [second, 60_000]] as const) {
    const spawn = bossSpawns(data).get(k)!
    bosses[k] = { map: spawn.map, mobId: spawn.mobId, respawnAtMs: at, lastKilledAtMs: 0, lastMvp: null, watched: false }
  }
  s = play({ ...s, bosses }, data, { kind: 'setBossQueue', partyId: 'p1', list: { ...list, entries: [{ key, repeats: 1 }, { key: second, repeats: 1 }] } })
  expect(s.parties.p1?.bossQueue?.index).toBe(1)
  expect(s.parties.p1?.bossQueue?.waitUntilMs).toBe(60_000)
  expect(advance(s, data, 59_999, []).state.parties.p1?.bossOrder).toBeNull()
  expect(advance(s, data, 60_000, []).state.parties.p1?.bossOrder?.key).toBe(second)
  const tied = { ...s, bosses: { ...bosses, [key]: { ...bosses[key]!, respawnAtMs: 60_000 } } }
  const restarted = play(tied, data, { kind: 'setBossQueue', partyId: 'p1', list: { ...list, entries: [{ key, repeats: 1 }, { key: second, repeats: 1 }] } })
  expect(restarted.parties.p1?.bossQueue?.index).toBe(0)
})

it('replays 8 hours of waiting and repeated respawns identically in one call or minute slices', () => {
  const s = play(start(), data, { kind: 'setBossQueue', partyId: 'p1', list: { ...list, loop: true } })
  const whole = catchUp(s, data, 8 * 3_600_000).state
  let sliced = s
  for (let i = 0; i < 480; i++) sliced = catchUp(sliced, data, 60_000).state
  expect(sliced).toEqual(whole)
  expect(sliced.rngState).toBe(whole.rngState)
  expect(whole.parties.p1?.bossQueue?.active).toBe(true)
})
it('automatic next-boss travel does not forgive a pre-existing wipe streak', () => {
  let s = play(start(), data, { kind: 'setBossQueue', partyId: 'p1', list: { ...list, entries: [{ key, repeats: 1 }, { key: 'prt_maze03:1039', repeats: 1 }] } })
  s = { ...s, parties: { ...s.parties, p1: { ...s.parties.p1!, wipeStreak: 2, wipeFreeFightMs: 0 } } }
  const done = advance(s, data, 120_000, []).state
  expect(done.parties.p1!.bossOrder?.key).toBe('prt_maze03:1039')
  expect(done.parties.p1!.wipeStreak).toBe(2)
})
it('keeps old v4 saves unchanged and round-trips the queue and named lists; refuses bad cursors', () => {
  const old = start()
  expect(parseSave(serializeSave(old))).toEqual({ state: old })
  const s = play(old, data, { kind: 'saveBossList', list }, { kind: 'setBossQueue', partyId: 'p1', list })
  expect(parseSave(serializeSave(s))).toEqual({ state: s })
  const bad = structuredClone(s)
  bad.parties.p1!.bossQueue!.index = -1
  expect(parseSave(serializeSave(bad))).toHaveProperty('error', 'invalid')
  expect(applyCommand(old, data, { kind: 'saveBossList', list: { ...list, entries: [{ key, repeats: 0 }] } }).error).not.toBeNull()
})
it('reports the trip fee of each automatic next-boss trip once in the away summary', () => {
  const rich = start(); rich.account.zeny = 1_000_000
  const s = play(rich, data, { kind: 'setBossQueue', partyId: 'p1', list: { ...list, entries: [{ key, repeats: 1 }, { key: 'prt_sewb4:1086', repeats: 1 }] } })
  const done = catchUp(s, data, 600_000)
  const row = done.summary.parties.p1!
  expect(row.zenySpent).toBeGreaterThan(0)
  expect(done.state.account.zeny - s.account.zeny).toBe(row.zenyEarned - row.zenySpent)
})
