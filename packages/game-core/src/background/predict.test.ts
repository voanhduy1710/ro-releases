import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { KNIGHT, addCharacter, debugGame, farmAt } from '../engine/test-kit.ts'
import { tuning } from '../tuning.ts'
import { catchUp } from './catch-up.ts'
import { predictAlerts } from './predict.ts'
import { plannedNovice } from './test-kit.ts'

const data = loadTestData()

describe('predictAlerts (stage 4 Task 11)', () => {
  it('the horizon and refresh are one day and five minutes (builder calls)', () => {
    expect(tuning.notifyHorizonMs).toBe(86_400_000)
    expect(tuning.notifyRefreshMs).toBe(300_000)
  })

  it('a party that will be held after 3 wipes inside the horizon: one alert, at the hold time catchUp reports; the state is not changed', () => {
    const state = plannedNovice(data, 'in_sphinx4')
    const text = JSON.stringify(state)
    const alerts = predictAlerts(state, data)
    const held = catchUp(state, data, tuning.notifyHorizonMs).summary.parties.p1?.alerts
    expect(held).toHaveLength(1)
    expect(alerts).toEqual([{ partyId: 'p1', kind: 'held', atMs: held?.[0]?.atMs }])
    expect(alerts[0]?.atMs).toBeGreaterThan(state.clockMs)
    expect(alerts[0]?.atMs).toBeLessThanOrEqual(state.clockMs + tuning.notifyHorizonMs)
    expect(JSON.stringify(state)).toBe(text)
    // Too short a horizon sees nothing yet.
    expect(predictAlerts(state, data, 1_000)).toEqual([])
  })

  it('a healthy party yields none', () => {
    const state = farmAt(addCharacter(debugGame(3), data, KNIGHT).state, data, 'prt_fild08')
    const rngState = state.rngState
    expect(predictAlerts(state, data)).toEqual([])
    expect(state.rngState).toBe(rngState)
  })
})
