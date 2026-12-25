// @vitest-environment happy-dom
import type { Command, GameState } from '@ro-idle/game-core'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoreApi } from 'zustand/vanilla'
import type { SpriteSpec } from '../../render/SpriteCanvas.tsx'
import type { GameStore } from '../../store/game-store.ts'

/**
 * A party that falls, played on the real game with the page drawn at every step: what the picture, its bar and the
 * text say of each member, from the last fall through the town to setting out again.
 */
const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, drawn: (_sprites: SpriteSpec[]): void => {} }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame: <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector),
    useFeed: () => useStore(runtime.store!, (store) => store.feed)
  }
})
vi.mock('../../render/SpriteCanvas.tsx', () => ({
  spriteNowMs: () => runtime.store!.getState().state.clockMs,
  SpriteCanvas: ({ sprites }: { sprites: SpriteSpec[] }) => { runtime.drawn(sprites); return null }
}))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: false, damageNumbers: false }) }))
vi.mock('./sheets.ts', () => ({ bodySheetOf: () => null, headSheetOf: () => null, monsterSheetOf: () => null }))
vi.mock('./Background.tsx', () => ({ Background: () => null }))
vi.mock('./Minimap.tsx', () => ({ Minimap: () => null }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { rosterFixture } from '../../store/roster-fixture.ts'
import { FightScene } from './FightScene.tsx'
import { maximaOf } from './maxima.ts'
import { memberView } from './member-view.ts'
import { type Scene, emptyScene } from './scene-model.ts'
import { useScene } from './use-scene.ts'

const data = getGameData()
const MEMBERS = ['c1', 'c2']
interface Drawn { atMs: number; activity: string; id: string; group: string; startedAtMs: number; hp: number; maxHp: number; text: string }
let drawn: Drawn[] = []
let picture: SpriteSpec[] = []
let shown: Scene = emptyScene('p1')

/** Notes the picture that is on the screen now, with the text beside it. */
function note(): void {
  const { state } = runtime.store!.getState()
  const party = state.parties.p1!
  for (const id of MEMBERS) {
    const sprite = picture.find((one) => one.key === `member-${id}`)!
    const character = state.characters[id]!
    const { action } = memberView(character, maximaOf(character, state, data), party, shown, data, state.clockMs)
    drawn.push({ atMs: state.clockMs, activity: party.activity.kind, id, group: sprite.group, startedAtMs: sprite.startedAtMs, hp: sprite.bars!.hp, maxHp: sprite.bars!.maxHp, text: action })
  }
}

function Page() {
  const party = runtime.store!.getState().state.parties.p1!
  const { scene, wakes, drop } = useScene('p1')
  shown = scene
  // Every picture that is made counts, also one that the next replaces at once.
  runtime.drawn = (sprites) => { picture = sprites; note() }
  return <FightScene party={party} width={360} scene={scene} wakes={wakes} drop={drop} />
}

/** Two level 1 Novices looking for a fight on `map`, changed as `change` says. */
function open(map: string, change: (state: GameState) => GameState = (state) => state) {
  const store = createGameStore(data, 1)
  let { state } = store.getState()
  const commands: Command[] = [
    ...['Ann', 'Bob'].map((name): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })),
    { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' },
    { kind: 'setPartyMap', partyId: 'p1', map }
  ]
  for (const command of commands) state = rosterFixture(state, data, command)
  const party = state.parties.p1!
  state = { ...state, parties: { ...state.parties, p1: { ...party, location: map, activity: { kind: 'fighting', nextEncounterAtMs: state.clockMs + 1_000 } } } }
  runtime.store = store
  store.getState().replaceState(change(state))
  store.getState().watch('p1')
  const view = render(<Page />)
  /** Plays on, a tenth of a second at a time, until the party does `activity`, and then for `moreMs`. */
  return (activity: string, moreMs = 0): void => {
    const step = (): void => {
      act(() => store.getState().step(100))
      view.rerender(<Page />)
      note()
    }
    for (let steps = 0; store.getState().state.parties.p1!.activity.kind !== activity; steps++) {
      if (steps > 6_000) throw new Error('the awaited moment never came')
      step()
    }
    for (let ms = 0; ms < moreMs; ms += 100) step()
  }
}
const of = (activity: string): Drawn[] => drawn.filter((one) => one.activity === activity)

beforeEach(() => { drawn = [] })
afterEach(cleanup)

describe('a party that falls while it is watched', () => {
  it('lies in town until it is healed, and sets out on its feet', () => {
    const play = open('in_sphinx4')
    play('restocking')
    const last = runtime.store!.getState().state.clockMs
    play('travelling', 3_000)
    const town = of('restocking')
    // The ten seconds of the town's service, both members, from the picture of the last fall on.
    expect(town.length).toBeGreaterThan(180)
    expect(town.filter((one) => one.group !== 'die' || one.hp !== 0 || one.text !== 'Defeated')).toEqual([])
    // The last fall is seen: it begins when it happens.
    expect(town.some((one) => one.atMs === last && one.startedAtMs === last)).toBe(true)

    const road = of('travelling')
    expect(road.length).toBeGreaterThan(60)
    expect(road.filter((one) => one.group !== 'walk' || one.hp !== one.maxHp || one.text !== 'Travelling')).toEqual([])
  })

  it('held in town after three wipes in a row, it stands there healed', () => {
    const play = open('in_sphinx4', (state) => ({ ...state, parties: { ...state.parties, p1: { ...state.parties.p1!, wipeStreak: 2 } } }))
    play('held', 3_000)
    expect(of('restocking').every((one) => one.group === 'die')).toBe(true)
    expect(of('held').length).toBeGreaterThan(60)
    expect(of('held').filter((one) => one.group !== 'idle' || one.hp !== one.maxHp)).toEqual([])
  })
})

describe('a trip to town with a member who was already down', () => {
  it('walks there with the others, lies in town until it is healed, and sets out on its feet', () => {
    const play = open('prt_fild08', (state) => ({
      ...state,
      characters: { ...state.characters, c2: { ...state.characters.c2!, hp: 0 } },
      parties: { ...state.parties, p1: { ...state.parties.p1!, activity: { kind: 'travelling', route: ['prt_fild08', 'prontera'], to: 'town', arriveAtMs: state.clockMs + 3_000 } } }
    }))
    play('restocking')
    expect(new Set(of('travelling').map((one) => one.group))).toEqual(new Set(['walk']))
    play('travelling', 3_000)
    const town = of('restocking')
    expect(town.filter((one) => one.id === 'c2' && (one.group !== 'die' || one.hp !== 0 || one.text !== 'Defeated'))).toEqual([])
    expect(town.filter((one) => one.id === 'c1' && (one.group === 'die' || one.text !== 'Shopping in town'))).toEqual([])
    const back = drawn.filter((one) => one.activity === 'travelling' && one.atMs > town.at(-1)!.atMs)
    expect(back.length).toBeGreaterThan(60)
    expect(back.filter((one) => one.group !== 'walk' || one.hp !== one.maxHp)).toEqual([])
  })
})
