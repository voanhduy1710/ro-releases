// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command, GameState, Party } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[], routes: [] as string[] }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame,
    useCharacter: (id: string) => useGame((store) => store.state.characters[id]),
    useParty: (id: string) => useGame((store) => store.state.parties[id]),
    useWatchedParty: () => useGame((store) => (store.watchPartyId === null ? undefined : store.state.parties[store.watchPartyId])),
    useFeed: () => useGame((store) => store.feed),
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('expo-router', () => ({
  useRouter: () => ({ push: (route: string) => runtime.routes.push(route), replace: (route: string) => runtime.routes.push(route), back: () => {}, canGoBack: () => false })
}))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: false }) }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null,
    headSheet: () => null,
    bodyColors: () => [0, 1, 2],
    hairColors: () => [0, 1],
    monsterSheet: () => null,
    itemIcon: () => null,
    skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }),
    background: () => null,
    mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
vi.mock('../../ui/art.tsx', async () => ({
  ...(await vi.importActual('../../ui/art.tsx')),
  useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} })
}))
// The map list is its own screen with its own tests; here only that the sheet opens on the right party matters.
vi.mock('../map/MapScreen.tsx', () => ({
  MapScreen: ({ partyId, onSent }: { partyId?: string; onSent?: () => void }) => (
    <div data-testid={`map-screen-${partyId ?? 'none'}`}>
      <button data-testid="map-sent" onClick={() => onSent?.()} />
    </div>
  )
}))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { dispatchRosterFixture } from '../../store/roster-fixture.ts'
import { LookScope } from '../../ui/look.tsx'
import { hideToast, toastStore } from '../../ui/toast-store.ts'
import { CharacterScreen } from '../character/CharacterScreen.tsx'
import { FightScreen } from './FightScreen.tsx'

const data = getGameData()
const make = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 0 } })
const state = (): GameState => runtime.store!.getState().state
const changeParty = (id: string, changes: Partial<Party>): void => {
  const before = state()
  runtime.store!.getState().replaceState({ ...before, parties: { ...before.parties, [id]: { ...before.parties[id]!, ...changes } } })
}
const show = () =>
  render(
    <LookScope surface="fight">
      <FightScreen />
    </LookScope>
  )

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  runtime.routes.length = 0
  dispatchRosterFixture(runtime.store, make('Aldric'))
  runtime.store.getState().watch('p1')
})
afterEach(() => {
  cleanup()
  hideToast()
})
const toast = (): string | undefined => toastStore.getState().current?.text

describe('Fight home layout (Task 2.5)', () => {
  it('has no arrows, no + New, no reasons line and no full-width boss button', () => {
    show()
    for (const id of ['party-previous', 'party-next', 'fight-bosses']) expect(screen.queryByTestId(id)).toBeNull()
    expect(screen.queryByText('+ New')).toBeNull()
    expect(screen.queryByText(/New character:/)).toBeNull()
    expect(screen.queryByText(/Town: /)).toBeNull()
    expect(screen.queryByText('MVP boss hunts')).toBeNull()
  })

  it('shows the chips even for one party, with its state and the zeny purse', () => {
    const before = state()
    runtime.store!.getState().replaceState({ ...before, account: { ...before.account, zeny: 1240 } })
    show()
    expect(screen.getByTestId('switch-p1').textContent).toContain('Aldric')
    expect(screen.getByTestId('zeny-purse').textContent).toBe('1,240 z')
  })

  it('has an action row of four buttons: Map, Town, Rules, Bosses', () => {
    show()
    const row = screen.getByTestId('action-row')
    for (const id of ['action-map', 'action-town', 'action-rules', 'action-bosses']) expect(row.contains(screen.getByTestId(id))).toBe(true)
    expect(row.querySelectorAll('[role="button"]')).toHaveLength(4)
    expect(getComputedStyle(row).flexWrap).not.toBe('wrap')
    fireEvent.click(screen.getByTestId('action-rules'))
    fireEvent.click(screen.getByTestId('action-bosses'))
    expect(runtime.routes).toHaveLength(2)
    expect(runtime.routes[0]).toMatch(/^\/character\?tab=rules&id=c1&at=\d+$/)
    expect(runtime.routes[1]).toBe('/bosses')
  })

  it('Map opens a full sheet on the party watched when it was pressed', () => {
    show()
    fireEvent.click(screen.getByTestId('action-map'))
    expect(screen.getByText(`Where should ${state().parties.p1!.name} go?`)).toBeTruthy()
    expect(screen.getByTestId('map-screen-p1')).toBeTruthy()
  })

  it('mounts one map sheet, and it keeps the party it was opened for while another is watched (Task 3.3)', () => {
    dispatchRosterFixture(runtime.store!, make('Bob'))
    show()
    expect(screen.queryByTestId('map-sheet-panel')).toBeNull()
    fireEvent.click(screen.getByTestId('action-map'))
    expect(screen.getAllByTestId('map-sheet-panel')).toHaveLength(1)
    act(() => runtime.store!.getState().watch('p2'))
    expect(screen.getByTestId('map-screen-p1')).toBeTruthy()
    expect(screen.queryByTestId('map-screen-p2')).toBeNull()
    expect(screen.getByText(`Where should ${state().parties.p1!.name} go?`)).toBeTruthy()
  })

  it('a held party shows Resume, which sends resumeParty, and Change map', () => {
    changeParty('p1', { activity: { kind: 'held', reason: 'wipes' }, wipeStreak: 3, location: state().parties.p1!.town })
    show()
    expect(screen.getByText('Held: 3 wipes in a row')).toBeTruthy()
    expect(screen.getByTestId('goal-strip').textContent).toMatch(/Held: 3 wipes in a rowWaiting in /)
    expect(screen.getByTestId('switch-p1').textContent).toContain('Held')
    fireEvent.click(screen.getByTestId('goal-change-map'))
    expect(screen.getByTestId('map-screen-p1')).toBeTruthy()
    fireEvent.click(screen.getByTestId('goal-resume'))
    expect(runtime.commands).toContainEqual({ kind: 'resumeParty', partyId: 'p1' })
    // The toast says what resuming did, not always "sets out again".
    const party = state().parties.p1!
    expect(toast()).toBe(party.targetMap === null ? `${party.name} is back in ${party.town}.` : `${party.name} sets out for ${party.targetMap}.`)
  })

  it('the goal strip goes where the goal points', () => {
    const before = state()
    runtime.store!.getState().replaceState({ ...before, characters: { ...before.characters, c1: { ...before.characters.c1!, statPoints: 5 } } })
    show()
    fireEvent.click(screen.getByTestId('goal-strip'))
    expect(runtime.routes).toHaveLength(1)
    expect(runtime.routes[0]).toMatch(/^\/character\?tab=status&id=c1&at=\d+$/)
  })

  it('has no standing Town reason line; a tap on the disabled Town says why in a toast', () => {
    changeParty('p1', { targetMap: null, activity: { kind: 'travelling', route: [state().parties.p1!.town], arriveAtMs: state().clockMs + 600_000, to: 'town' } })
    show()
    expect(screen.getByTestId('action-town').getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByTestId('town-reason')).toBeNull()
    expect(screen.queryByText(/^On the way to /)).toBeNull()
    fireEvent.click(screen.getByTestId('action-town-why'))
    expect(toast()).toMatch(/^On the way to /)
  })

  it('the Map sheet closes after a party is sent, and when its party is gone', () => {
    dispatchRosterFixture(runtime.store!, make('Bob'))
    show()
    fireEvent.click(screen.getByTestId('action-map'))
    fireEvent.click(screen.getByTestId('map-sent'))
    expect(screen.queryByTestId('map-screen-p1')).toBeNull()
    fireEvent.click(screen.getByTestId('action-map'))
    expect(screen.getByTestId('map-screen-p1')).toBeTruthy()
    act(() => {
      const before = state()
      const { p1: _gone, ...parties } = before.parties
      runtime.store!.getState().replaceState({ ...before, parties })
    })
    expect(screen.queryByTestId('map-screen-p1')).toBeNull()
  })

  it('12 parties and a 24-letter name: the chips scroll sideways and the place line stays one line', () => {
    for (let n = 2; n <= 12; n++) dispatchRosterFixture(runtime.store!, make(`Hero${n}`))
    changeParty('p1', { name: 'Abcdefghijklmnopqrstuvwx' })
    show()
    for (let n = 1; n <= 12; n++) expect(screen.getByTestId(`switch-p${n}`)).toBeTruthy()
    expect(getComputedStyle(screen.getByTestId('party-chips')).overflowX).toMatch(/auto|scroll/)
    expect(getComputedStyle(screen.getByTestId('place-line')).whiteSpace).toBe('nowrap')
  })

  it('a chip only changes the watched party: no command', () => {
    for (const name of ['Bob', 'Cid']) dispatchRosterFixture(runtime.store!, make(name))
    show()
    fireEvent.click(screen.getByTestId('switch-p3'))
    expect(runtime.store!.getState().watchPartyId).toBe('p3')
    expect(runtime.commands).toEqual([])
  })
})

describe('Character screen route params (Task 2.5)', () => {
  it('applies every push again, even after the player changed tab or character by hand', () => {
    dispatchRosterFixture(runtime.store!, make('Bob'))
    const { rerender } = render(<CharacterScreen tab="rules" characterId="c2" at="1" />)
    fireEvent.click(screen.getByRole('tab', { name: /^Status/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Switch' }))
    fireEvent.click(screen.getByTestId('roster-c1'))
    expect(screen.getByTestId('character-switcher').textContent).toContain('Aldric')
    expect(screen.getByRole('tab', { name: /^Status/ }).getAttribute('aria-selected')).toBe('true')
    rerender(<CharacterScreen tab="rules" characterId="c2" at="2" />)
    expect(screen.getByRole('tab', { name: 'Rules' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('character-switcher').textContent).toContain('Bob')
  })

  it('opens the asked sub-tab on the asked character and ignores unknown values', () => {
    dispatchRosterFixture(runtime.store!, make('Bob'))
    const { unmount } = render(<CharacterScreen tab="rules" characterId="c2" />)
    expect(screen.getByRole('tab', { name: 'Rules' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('character-switcher').textContent).toContain('Bob')
    unmount()
    render(<CharacterScreen tab="nonsense" characterId="c99" />)
    expect(screen.getByRole('tab', { name: /^Status/ }).getAttribute('aria-selected')).toBe('true')
  })
})
