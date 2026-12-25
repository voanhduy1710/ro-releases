import { advance, applyCommand, BACKGROUND_SUMMARY_KINDS, type Command } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../data/game-data.ts'
import { playDemo } from '../debug/play-demo.ts'
import { FEED_LIMIT } from './feed.ts'
import { createGameStore, type Engine } from './game-store.ts'
import { liveRates } from './live-earnings.ts'
import { dispatchRosterFixture } from './roster-fixture.ts'

const data = getGameData()
const newCharacter = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })

/** A store on the real engine that also notes every `advance` call it makes. */
function spied() {
  const calls: { dtMs: number; watch: readonly string[] | undefined; collectEvents: boolean | undefined }[] = []
  const engine: Engine = {
    applyCommand,
    advance: (state, gameData, dtMs, watch, options) => {
      calls.push({ dtMs, watch, collectEvents: options?.collectEvents })
      return advance(state, gameData, dtMs, watch, options)
    }
  }
  return { store: createGameStore(data, 1, engine), calls }
}

/** A store whose first character (the demo's Novice) has walked to `prt_fild08` and is looking for its first monster. */
function farming() {
  const rig = spied()
  const { dispatch, skip } = rig.store.getState()
  expect(playDemo('Aya', dispatch, () => rig.store.getState().state)).toBeNull()
  // Served in town, then one map's walk; four minutes are more than enough.
  skip(240_000)
  expect(rig.store.getState().state.parties.p1?.location).toBe('prt_fild08')
  rig.calls.length = 0
  return rig
}

describe('step', () => {
  it('hands the engine whole milliseconds and carries the fraction: 16.4 three times is 16, 16, 17', () => {
    const { store, calls } = spied()
    for (let frame = 0; frame < 3; frame++) store.getState().step(16.4)
    expect(calls.map((call) => call.dtMs)).toEqual([16, 16, 17])
    expect(store.getState().state.clockMs).toBe(49)
  })

  it('loses no time over many uneven frames', () => {
    const { store } = spied()
    for (let frame = 0; frame < 1_000; frame++) store.getState().step(frame % 2 === 0 ? 16.67 : 8.33)
    expect(store.getState().state.clockMs).toBe(12_500)
  })

  it('ignores a step of no time, negative time or a broken number', () => {
    const { store, calls } = spied()
    const before = store.getState().state
    for (const dt of [0, -5, Number.NaN]) store.getState().step(dt)
    expect(calls).toEqual([])
    expect(store.getState().state).toBe(before)
  })

  it('asks for the events of the watched party only, and of nobody while there is no party', () => {
    const { store, calls } = spied()
    store.getState().step(16)
    expect(calls[0]?.watch).toEqual([])
    store.getState().dispatch(newCharacter('Aya'))
    expect(store.getState().watchPartyId).toBe('p1')
    store.getState().step(16)
    expect(calls[1]?.watch).toEqual(['p1'])
  })

  it('puts what happens into the feed in order, numbered from 1', () => {
    const { store } = farming()
    for (let second = 0; second < 120; second++) store.getState().step(1_000)
    const { feed, eventCount } = store.getState()
    expect(feed.length).toBeGreaterThan(0)
    expect(feed.some((entry) => entry.event.kind === 'encounterStart')).toBe(true)
    expect(feed.at(-1)?.seq).toBe(eventCount)
    expect(feed.every((entry, at) => at === 0 || entry.seq === (feed[at - 1]?.seq ?? 0) + 1)).toBe(true)
    expect(feed.every((entry, at) => at === 0 || entry.atMs >= (feed[at - 1]?.atMs ?? 0))).toBe(true)
  })

  it('keeps the feed at 200 however long the game runs', () => {
    const { store } = farming()
    for (let minute = 0; minute < 120; minute++) store.getState().step(60_000)
    const { feed, eventCount } = store.getState()
    expect(eventCount).toBeGreaterThan(FEED_LIMIT)
    expect(feed).toHaveLength(FEED_LIMIT)
    expect(feed[0]?.seq).toBe(eventCount - FEED_LIMIT + 1)
  })

  it('reports nothing of a party that is not watched', () => {
    const { store } = farming()
    const { dispatch, watch, step } = store.getState()
    dispatchRosterFixture(store, newCharacter('Bo'))
    watch('p2')
    for (let second = 0; second < 300; second++) step(1_000)
    // Stage 4 Task 6 (contract A4): a party nobody watches reports only its summary events (level ups, wipes, rare drops…).
    expect(store.getState().feed.every((entry) => BACKGROUND_SUMMARY_KINDS.has(entry.event.kind))).toBe(true)
    // The party nobody watches fought all the same.
    expect(store.getState().state.characters.c1?.baseLevel).toBeGreaterThan(1)
  })
})

describe('skip', () => {
  it('moves the game on without events', () => {
    const { store, calls } = farming()
    store.getState().skip(600_000)
    expect(calls).toEqual([{ dtMs: 600_000, watch: [], collectEvents: false }])
    expect(store.getState().feed).toEqual([])
    expect(store.getState().state.characters.c1?.baseLevel).toBeGreaterThan(1)
  })

  it('gives the same game as stepping the same time with nobody watched', () => {
    const a = farming().store
    const b = farming().store
    // Stage 4 Task 6: `skip` moves every party by measured rates; stepping does the same for a party nobody watches.
    // A watched party is played blow by blow instead, so it is not expected to match.
    b.getState().watch(null)
    a.getState().skip(600_000)
    for (let second = 0; second < 600; second++) b.getState().step(1_000)
    expect(b.getState().state).toEqual(a.getState().state)
  })
})

describe('dispatch', () => {
  it('applies a command at once', () => {
    const { store } = spied()
    expect(store.getState().dispatch(newCharacter('Aya'))).toBeNull()
    expect(store.getState().state.characters.c1?.name).toBe('Aya')
  })

  it('returns the error of a refused command and leaves the very same state', () => {
    const { store } = spied()
    const before = store.getState().state
    let notified = 0
    store.subscribe(() => void (notified += 1))
    const error = store.getState().dispatch({ kind: 'setPartyMap', partyId: 'p9', map: 'prt_fild08' })
    expect(error).toMatchObject({ kind: 'unknownParty' })
    expect(store.getState().state).toBe(before)
    expect(notified).toBe(0)
  })

  it('lands between two steps: the step after it plays the changed game', () => {
    const { store } = spied()
    store.getState().dispatch(newCharacter('Aya'))
    store.getState().step(100)
    store.getState().dispatch({ kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
    store.getState().step(100)
    expect(store.getState().state.clockMs).toBe(200)
    expect(store.getState().state.parties.p1?.targetMap).toBe('prt_fild08')
  })
})

describe('watch and replaceState', () => {
  it('deletion switches to a populated party and clears the old feed, then to the creation empty state', () => {
    const { store } = farming()
    dispatchRosterFixture(store, newCharacter('Bo'))
    dispatchRosterFixture(store, newCharacter('Cy'))
    store.getState().step(60_000)
    store.getState().dispatch({ kind: 'deleteCharacter', characterId: 'c1' })
    expect(store.getState()).toMatchObject({ watchPartyId: 'p2', feed: [] })
    store.getState().dispatch({ kind: 'deleteCharacter', characterId: 'c2' })
    expect(store.getState().watchPartyId).toBe('p3')
    store.getState().dispatch({ kind: 'deleteCharacter', characterId: 'c3' })
    expect(store.getState()).toMatchObject({ watchPartyId: null, state: { parties: {} } })
  })

  it('never watches an empty party, including a newly created staging party', () => {
    const { store } = spied()
    store.getState().dispatch({ kind: 'createParty', name: 'Empty' })
    store.getState().watch('p1')
    expect(store.getState().watchPartyId).toBeNull()
    store.getState().dispatch(newCharacter('Ann'))
    store.getState().watch('p1')
    expect(store.getState().watchPartyId).toBe('p2')
  })
  it('watching another party empties the feed', () => {
    const { store } = farming()
    for (let second = 0; second < 60; second++) store.getState().step(1_000)
    expect(store.getState().feed.length).toBeGreaterThan(0)
    dispatchRosterFixture(store, newCharacter('Bo'))
    store.getState().watch('p2')
    expect(store.getState()).toMatchObject({ watchPartyId: 'p2', feed: [] })
  })

  /** `farming` plus Bo in p2, with Aya, alone in p1, ready to become a Swordman (the items in the storage). */
  function ayaReadyForSwordman() {
    const rig = farming()
    const { store } = rig
    dispatchRosterFixture(store, newCharacter('Bo'))
    const game = store.getState().state
    const aya = game.characters.c1!
    const basic = data.skillByName('NV_BASIC')!.id
    const stacks = { ...game.account.storage.stacks }
    for (const name of ['Jellopy', 'Clover', 'Fluff']) stacks[data.itemByName(name)!.id] = 50
    store.getState().replaceState({
      ...game,
      account: { ...game.account, storage: { ...game.account.storage, stacks } },
      characters: { ...game.characters, c1: { ...aya, jobLevel: 10, skillPoints: 0, skills: { ...aya.skills, [basic]: 9 } } }
    })
    store.getState().watch('p1')
    expect(store.getState().dispatch({ kind: 'startJobChange', characterId: 'c1', toJob: 'Swordman' })).toBeNull()
    return rig
  }

  it('watches a solo party again when a job change makes it again (final review M-6)', () => {
    const { store } = ayaReadyForSwordman()
    expect(store.getState().state.parties.p1).toBeUndefined()
    expect(store.getState().watchPartyId).toBe('p2')

    const readyAtMs = store.getState().state.characters.c1!.jobChange!.readyAtMs
    store.getState().step(readyAtMs - store.getState().state.clockMs - 1_000)
    expect(store.getState().watchPartyId).toBe('p2')
    store.getState().step(2_000)
    expect(store.getState().state.parties.p1?.members).toEqual(['c1'])
    expect(store.getState()).toMatchObject({ watchPartyId: 'p1', feed: [] })
  })

  it('does not take the watch back once the player chose a party meanwhile', () => {
    const { store } = ayaReadyForSwordman()
    store.getState().watch('p2')
    store.getState().skip(store.getState().state.characters.c1!.jobChange!.readyAtMs - store.getState().state.clockMs + 1_000)
    expect(store.getState().state.parties.p1?.members).toEqual(['c1'])
    expect(store.getState().watchPartyId).toBe('p2')
  })

  it('after a reload during a solo job change wait, the party is watched once the change makes it again', () => {
    const { store } = ayaReadyForSwordman()
    const waiting = store.getState().state
    // Reload: a game with no populated party at all (the only one is away), so nothing is watched.
    const { store: reloaded } = farming()
    const readyAtMs = waiting.characters.c1!.jobChange!.readyAtMs
    reloaded.getState().replaceState({ ...waiting, parties: { ...waiting.parties, p2: { ...waiting.parties.p2!, members: [] } } })
    expect(reloaded.getState().watchPartyId).toBeNull()
    reloaded.getState().skip(readyAtMs - waiting.clockMs + 1_000)
    expect(reloaded.getState().state.parties.p1?.members).toEqual(['c1'])
    expect(reloaded.getState().watchPartyId).toBe('p1')
  })

  it('does not watch a party after the player chose to watch nobody', () => {
    const { store } = farming()
    store.getState().watch(null)
    store.getState().step(1_000)
    expect(store.getState().watchPartyId).toBeNull()
  })

  it('a replaced game starts with an empty feed and watches its own first party', () => {
    const other = spied().store
    other.getState().dispatch(newCharacter('Cy'))
    const { store } = farming()
    for (let second = 0; second < 60; second++) store.getState().step(1_000)
    store.getState().replaceState(other.getState().state)
    expect(store.getState().state).toBe(other.getState().state)
    expect(store.getState()).toMatchObject({ watchPartyId: 'p1', feed: [] })
  })
})

describe('clearFeed', () => {
  it('hands out a new empty feed also when it is empty already, so the scene is taken anew after time away', () => {
    const { store } = farming()
    const before = store.getState().feed
    expect(before).toEqual([])
    store.getState().catchUpSkip(60_000)
    store.getState().clearFeed()
    expect(store.getState().feed).toEqual([])
    expect(store.getState().feed).not.toBe(before)
  })
})

describe('live earnings (phase 2 fix 1)', () => {
  it('measures the watched party from its stepped events, and starts again after time made up without events', () => {
    const { store } = farming()
    for (let second = 0; second < 180; second++) store.getState().step(1_000)
    const live = store.getState().live
    expect(live?.partyId).toBe('p1')
    expect(liveRates(live!, store.getState().state.clockMs)?.killsPerHour ?? 0).toBeGreaterThan(0)
    store.getState().catchUpSkip(60_000)
    expect(store.getState().live).toBeNull()
    store.getState().step(1_000)
    expect(store.getState().live?.startMs).toBe(store.getState().state.clockMs - 1_000)
    store.getState().watch(null)
    expect(store.getState().live).toBeNull()
  })
})
