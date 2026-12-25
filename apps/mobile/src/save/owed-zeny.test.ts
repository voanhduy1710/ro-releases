import type { Command, GameState, PartyId, SkillRule } from '@ro-idle/game-core'
import { expect, it } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { createGameStore } from '../store/game-store.ts'
import { rosterFixture } from '../store/roster-fixture.ts'
import { createFakeStorage } from './fake-storage.ts'
import { createLocalSave } from './local-save.ts'
import { createSaveStatus } from './save-status.ts'

/**
 * Repair after 0.3.0, played through the app's own store and local save: one party is shown while a Merchant's party
 * fights with Mammonite off the screen. In 0.3.0 a change of the Merchant stopped every save for about an hour, and for as long
 * as the Merchant's party was shown afterwards.
 */
const data = getGameData()
const MAMMONITE = 42
/** What one cast of level 5 costs (skill_db). */
const CAST_COSTS = 500
const SHOWN = 'p1'
const OFF_SCREEN = 'p2'

const rules = (last: SkillRule['when']): SkillRule[] => [
  { id: 's', enabled: true, when: { kind: 'selfHpBelow', percent: 40 }, then: { kind: 'sit' } },
  { id: 'm', enabled: true, when: last, then: { kind: 'skill', skillId: MAMMONITE, level: 5 } }
]

function twoParties(): GameState {
  const store = createGameStore(data, 7)
  let state = store.getState().state
  const run = (command: Command): void => void (state = rosterFixture(state, data, command))
  run({ kind: 'setDebug', on: true })
  run({ kind: 'debugGiveZeny', amount: 5_000_000 })
  run({ kind: 'createCharacter', name: 'Front', gender: 'Male', hair: { style: 1, color: 1 } })
  run({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 40, jobLevel: 30, job: 'Swordman' })
  run({ kind: 'createCharacter', name: 'Smith', gender: 'Male', hair: { style: 1, color: 1 } })
  run({ kind: 'debugSetLevel', characterId: 'c2', baseLevel: 40, jobLevel: 35, job: 'Merchant' })
  for (const [stat, points] of [['str', 45], ['vit', 25], ['dex', 12]] as const) for (let point = 0; point < points; point++) run({ kind: 'raiseStat', characterId: 'c2', stat })
  run({ kind: 'debugSetSkill', characterId: 'c2', skillId: MAMMONITE, level: 5 })
  run({ kind: 'setSkillRules', characterId: 'c2', rules: rules({ kind: 'always' }) })
  const on = (id: PartyId, map: string) => ({ ...state.parties[id]!, targetMap: map, location: map, activity: { kind: 'fighting' as const, nextEncounterAtMs: state.clockMs + 1000 }, encounter: null })
  return { ...state, parties: { ...state.parties, [SHOWN]: on(SHOWN, 'prt_fild08'), [OFF_SCREEN]: on(OFF_SCREEN, 'prt_fild08') } }
}

function app() {
  let clock = 1_000_000
  const fake = createFakeStorage()
  const start = () => {
    const store = createGameStore(data, 1)
    const status = createSaveStatus()
    const save = createLocalSave({
      storage: fake.storage, appVersion: 'test', nowMs: () => clock,
      game: { getState: () => store.getState().state, replaceState: (state) => store.getState().replaceState(state), isCatchingUp: () => false },
      owe: () => undefined, status, setTimer: () => 0, clearTimer: () => undefined, log: () => undefined
    })
    return { store, status, save }
  }
  return { ...start(), restart: start, wait: (ms: number) => void (clock += ms) }
}

const owedNow = (state: GameState): number => {
  const bg = state.parties[OFF_SCREEN]!.background!
  return bg.carry.zeny + (bg.chunk === null || bg.rates === null ? 0 : (bg.rates.zenyPerHour * (bg.chunk.paidToMs - bg.chunk.startMs)) / 3_600_000)
}

it('a change of the party off the screen: saving goes on, and the zeny owed is paid once', async () => {
  const run = app()
  await run.save.loadOnStart()
  run.store.getState().replaceState(twoParties())
  run.store.getState().watch(SHOWN)
  const state = (): GameState => run.store.getState().state
  const play = (minutes: number): void => {
    for (let second = 0; second < minutes * 60; second += 5) run.store.getState().step(5_000)
    run.wait(minutes * 60_000)
  }
  // Zeny in the purse and zeny still owed together: only the fights may change it.
  const worth = (): number => state().account.zeny + owedNow(state())

  play(20)
  const changes: Command[] = [
    { kind: 'setSkillRules', characterId: 'c2', rules: rules({ kind: 'selfSpAtLeast', percent: 10 }) },
    { kind: 'setSkillRules', characterId: 'c2', rules: rules({ kind: 'always' }) },
    { kind: 'raiseStat', characterId: 'c2', stat: 'str' },
    { kind: 'setPartyMap', partyId: OFF_SCREEN, map: 'prt_fild05' }
  ]
  for (const command of changes) {
    const [purse, before, owed] = [state().account.zeny, worth(), owedNow(state())]
    expect(owed).toBeLessThan(-CAST_COSTS)
    expect(run.store.getState().dispatch(command)).toBeNull()
    await run.save.saveNow()
    expect(run.status.getState().lastProblem).toBeNull()
    expect(worth()).toBeCloseTo(before, 4)
    expect(state().account.zeny).toBe(purse + Math.trunc(owed))

    // What was written is the very game that is played, and loading it pays nothing again.
    const again = run.restart()
    await again.save.loadOnStart()
    expect(again.store.getState().state).toEqual(state())
    play(10)
  }

  // Shown now: its casts are paid one by one, and saving still goes on.
  run.store.getState().watch(OFF_SCREEN)
  run.store.getState().step(1_000)
  const purse = state().account.zeny
  let casts = 0
  const seen = new Set<number>()
  for (let second = 0; second < 600; second++) {
    run.store.getState().step(1_000)
    for (const entry of run.store.getState().feed) {
      if (seen.has(entry.seq)) continue
      seen.add(entry.seq)
      if (entry.event.kind === 'skillUsed' && entry.event.skillId === MAMMONITE) casts++
    }
  }
  expect(casts).toBeGreaterThan(5)
  expect(purse - state().account.zeny).toBe(casts * CAST_COSTS)
  expect((await run.save.saveNow()).kind).toBe('saved')
})
