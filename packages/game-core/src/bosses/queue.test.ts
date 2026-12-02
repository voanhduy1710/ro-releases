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
it('kills, skips the repeat on cooldown, and returns without inventing another reward', () => {
  const s = play(start(), data, { kind: 'setBossQueue', partyId: 'p1', list })
  const whole = advance(s, data, 120_000, [])
  expect(whole.events.filter(e => e.kind === 'bossDefeated')).toHaveLength(1)
  expect(whole.state.parties.p1?.bossQueue?.active).toBe(false)
  expect(whole.state.parties.p1?.bossOrder).toBeNull()
  let sliced = s
  for (let i = 0; i < 120; i++) sliced = advance(sliced, data, 1000, []).state
  expect(sliced).toEqual(whole.state)
})
it('skips an unavailable boss and boundedly stops a fully blocked loop', () => {
  let s = start()
  const spawn = bossSpawns(data).get(key)!
  s = { ...s, bosses: { [key]: { map: spawn.map, mobId: spawn.mobId, respawnAtMs: 999999, lastKilledAtMs: 0, lastMvp: null, watched: false } } }
  s = play(s, data, { kind: 'setBossQueue', partyId: 'p1', list: { ...list, loop: true } })
  expect(s.parties.p1?.bossQueue?.active).toBe(false)
  expect(s.parties.p1?.bossQueue?.note).toContain('skipped')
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
