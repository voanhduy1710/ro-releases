import { createNewGame, type GameState, type PredictedAlert } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { readableMapName } from '../data/map-name-table.ts'
import { alertSentence, bossUpSentence, notifyNames, planNotifications } from './schedule.ts'

const placeName = (map: string): string => readableMapName(map) ?? map

/** A game with parties p1 (town Prontera) and p2 (town Payon), named as the plan's texts. */
function game(): GameState {
  const state = createNewGame(1)
  const party = (id: string, name: string, town: string) => ({
    id,
    name,
    members: [],
    targetMap: null,
    town,
    location: town,
    activity: { kind: 'idle' as const },
    encounter: null,
    wipeStreak: 0,
    useKafra: true
  })
  return { ...state, parties: { p1: party('p1', 'Party 1', 'prontera'), p2: party('p2', 'Party 2', 'payon') } }
}

const names = notifyNames(game(), placeName)

describe('planNotifications (stage 4 Task 11)', () => {
  const clockMs = 1_000_000
  const nowWallMs = 1_700_000_000_000
  const alerts: PredictedAlert[] = [
    { partyId: 'p1', kind: 'restockFailed', atMs: clockMs + 600_000 },
    { partyId: 'p2', kind: 'held', atMs: clockMs + 3_600_000 },
    { partyId: 'p2', kind: 'restockFailed', atMs: clockMs - 1 },
    { partyId: 'p1', kind: 'held', atMs: clockMs }
  ]

  it('turns game times into wall times and drops alerts not ahead', () => {
    const planned = planNotifications(alerts, clockMs, nowWallMs, names)
    expect(planned.map((n) => n.atWallMs)).toEqual([nowWallMs + 600_000, nowWallMs + 3_600_000])
    expect(planned.map((n) => n.body)).toEqual(['Party 1 is waiting in its town: a restock item could not be bought.', 'Party 2 is held in Payon after 3 wipes.'])
    expect(planned.every((n) => n.title.length > 0)).toBe(true)
  })

  it('planning twice gives the same ids, and a repeated alert is planned once', () => {
    const first = planNotifications(alerts, clockMs, nowWallMs, names)
    const again = planNotifications([...alerts, alerts[0] as PredictedAlert], clockMs, nowWallMs + 5, names)
    expect(again.map((n) => n.id)).toEqual(first.map((n) => n.id))
    expect(new Set(first.map((n) => n.id)).size).toBe(first.length)
  })

  it('names: an unknown party falls back to its id; the sentences are the plan texts', () => {
    expect(names.partyName('p9')).toBe('p9')
    const g = game()
    const blank = { ...g, parties: { p1: { ...g.parties.p1!, name: '' } } }
    expect(notifyNames(blank, placeName).partyName('p1')).toBe('Party')
    expect(alertSentence('held', 'Party 2', 'Payon')).toBe('Party 2 is held in Payon after 3 wipes.')
    expect(alertSentence('restockFailed', 'Party 1', 'Prontera')).toBe('Party 1 is waiting in its town: a restock item could not be bought.')
  })

  it('stage 6 Task 3: a watched boss back is a notification of its own, named by its map', () => {
    const boss: PredictedAlert = { partyId: null, kind: 'bossUp', key: 'prt_maze03:1039', atMs: clockMs + 7_200_000 }
    const planned = planNotifications([...alerts, boss], clockMs, nowWallMs, names)
    const last = planned.at(-1)
    expect(last?.id).toBe(`alert:boss:prt_maze03:1039:${clockMs + 7_200_000}`)
    expect(last?.atWallMs).toBe(nowWallMs + 7_200_000)
    expect(last?.body).toBe(bossUpSentence(placeName('prt_maze03')))
    expect(bossUpSentence('Payon Cave')).toBe('The MVP boss of Payon Cave has respawned.')
    // Names made by hand without the boss's place show the map code.
    const bare = { partyName: names.partyName, townName: names.townName }
    expect(planNotifications([boss], clockMs, nowWallMs, bare)[0]?.body).toBe('The MVP boss of prt_maze03 has respawned.')
  })
})
