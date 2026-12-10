import { describe, expect, it } from 'vitest'
import { jobChangeFieldsProblem } from './job-change-shape.ts'

describe('jobChangeFieldsProblem', () => {
  const withReadyAt = (readyAtMs: unknown) => jobChangeFieldsProblem({ jobChange: { toJob: 'Knight', readyAtMs } }, 'characters.c1')

  it('takes a whole, non-negative readyAtMs', () => {
    expect(withReadyAt(0)).toBeNull()
    expect(withReadyAt(14_400_000)).toBeNull()
    expect(jobChangeFieldsProblem({ jobChange: null }, 'characters.c1')).toBeNull()
  })

  it('refuses a readyAtMs that is a fraction, not a number, negative or too large to be exact', () => {
    for (const bad of [1000.5, Number.NaN, -1, Infinity, Number.MAX_SAFE_INTEGER + 1, '1000']) {
      expect(withReadyAt(bad), String(bad)).toContain('characters.c1.jobChange.readyAtMs')
    }
  })

  it('takes an optional partyId, text when present (owner 2026-12-11)', () => {
    const withParty = (partyId: unknown) => jobChangeFieldsProblem({ jobChange: { toJob: 'Knight', readyAtMs: 0, partyId } }, 'characters.c1')
    expect(withParty(undefined)).toBeNull()
    expect(withParty('p1')).toBeNull()
    for (const bad of [null, 1, {}, ['p1']]) expect(withParty(bad), String(bad)).toContain('characters.c1.jobChange.partyId')
  })

  it('takes an optional party snapshot shaped as the party it was (fix round 1)', () => {
    const party = { id: 'p1', name: 'Lone', targetMap: 'prt_fild08', town: 'prontera', location: 'prt_fild08', useKafra: true }
    const withSnapshot = (snapshot: unknown) =>
      jobChangeFieldsProblem({ jobChange: { toJob: 'Knight', readyAtMs: 0, partyId: 'p1', party: snapshot } }, 'characters.c1')
    expect(withSnapshot(undefined)).toBeNull()
    expect(withSnapshot(party)).toBeNull()
    expect(withSnapshot({ ...party, targetMap: null, roam: null, bossQueue: null })).toBeNull()
    expect(withSnapshot({ ...party, roam: { maps: ['prt_fild08'], mode: 'kills', every: 10, index: 0, kills: 0, nextAtMs: 0, active: true } })).toBeNull()
    const bad: unknown[] = [
      null,
      'p1',
      { ...party, id: 'p2' },
      { ...party, name: 3 },
      { ...party, town: undefined },
      { ...party, targetMap: 5 },
      { ...party, useKafra: 'yes' },
      { ...party, roam: { maps: [] } },
      { ...party, bossQueue: { name: 'Q' } }
    ]
    for (const snapshot of bad) expect(withSnapshot(snapshot), JSON.stringify(snapshot)).toContain('characters.c1.jobChange.party')
  })
})
