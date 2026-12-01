import { BACKGROUND_SUMMARY_KINDS, createNewGame, type Command } from '@ro-idle/game-core'
import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { playDemo } from '../debug/play-demo.ts'
import { gameStore, useCharacter, useFeed, useGame, useParty } from './use-game.ts'

// Tells React that state changes in this file are wrapped in `act` on purpose.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const newCharacter = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })

/** How often each test screen has rendered. */
let renders: Record<string, number> = {}
const count = (name: string): void => void (renders[name] = (renders[name] ?? 0) + 1)

function CharacterScreen({ id }: { id: string }) {
  count(`character ${id}`)
  return useCharacter(id)?.name ?? null
}
function PartyScreen({ id }: { id: string }) {
  count(`party ${id}`)
  return useParty(id)?.location ?? null
}
function ClockScreen() {
  count('clock')
  return String(useGame((store) => store.state.clockMs))
}
function FeedScreen() {
  count('feed')
  return String(useFeed().length)
}

let screens: ReactTestRenderer

beforeEach(() => {
  renders = {}
  const store = gameStore.getState()
  store.replaceState(createNewGame(1))
  store.dispatch(newCharacter('Aya'))
  const first = gameStore.getState().state
  store.replaceState({ ...first, characters: { ...first.characters, c1: { ...first.characters.c1!, baseLevel: 30 } } })
  playDemo('Bo', store.dispatch, () => gameStore.getState().state)
  act(() => {
    screens = create(
      createElement(
        'root',
        null,
        createElement(CharacterScreen, { id: 'c1' }),
        createElement(CharacterScreen, { id: 'c2' }),
        createElement(PartyScreen, { id: 'p1' }),
        createElement(PartyScreen, { id: 'p2' }),
        createElement(ClockScreen),
        createElement(FeedScreen)
      )
    )
  })
})

afterEach(() => act(() => screens.unmount()))

describe('screens re-render only for their own slice', () => {
  it('everything rendered once to begin with', () => {
    expect(renders).toEqual({ 'character c1': 1, 'character c2': 1, 'party p1': 1, 'party p2': 1, clock: 1, feed: 1 })
  })

  it('a command that changes character B does not re-render the screen of character A', () => {
    const before = gameStore.getState().state.characters
    act(() => {
      gameStore.getState().dispatch({ kind: 'resetStats', characterId: 'c2' })
    })
    const after = gameStore.getState().state.characters
    expect(after.c2).not.toBe(before.c2)
    expect(after.c1).toBe(before.c1)
    expect(renders['character c2']).toBe(2)
    expect(renders['character c1']).toBe(1)
  })

  it('ten minutes of frames in which only B fights re-render B and the clock, never A', () => {
    const a = gameStore.getState().state.characters.c1
    const frames = 36_000
    // One `act` per frame, so that React renders after every frame as it does on screen.
    for (let frame = 0; frame < frames; frame++) act(() => gameStore.getState().step(1_000 / 60))
    const state = gameStore.getState().state
    expect(state.clockMs).toBe(600_000)
    expect(state.characters.c2?.baseLevel).toBeGreaterThan(1)
    expect(state.characters.c1).toBe(a)
    expect(renders['character c1']).toBe(1)
    expect(renders['party p1']).toBe(1)
    expect(renders['character c2']).toBeGreaterThan(5)
    expect(renders['party p2']).toBeGreaterThan(50)
    expect(renders.clock).toBe(frames + 1)
    // The watched party is A's, which stands in town. B is not watched, so only its summary events arrive (stage 4
    // Task 6, contract A4: level ups, rare drops, wipes…): the feed's screen renders once more per such event at most.
    const feed = gameStore.getState().feed
    expect(feed.every((entry) => BACKGROUND_SUMMARY_KINDS.has(entry.event.kind))).toBe(true)
    expect(renders.feed).toBeLessThanOrEqual(1 + feed.length)
    expect(renders.feed).toBeLessThan(60)
  })

  it('a frame in which nothing happens re-renders only what shows the clock', () => {
    act(() => gameStore.getState().step(16))
    expect(renders).toEqual({ 'character c1': 1, 'character c2': 1, 'party p1': 1, 'party p2': 1, clock: 2, feed: 1 })
  })
})
