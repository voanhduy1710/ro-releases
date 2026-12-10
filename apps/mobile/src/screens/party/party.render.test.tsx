// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildPlanPreset, type Command } from '@ro-idle/game-core'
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
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('expo-router', () => ({
  useRouter: () => ({ push: (route: string) => runtime.routes.push(route), replace: (route: string) => runtime.routes.push(route), back: () => {}, canGoBack: () => false })
}))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null,
    headSheet: () => null,
    monsterSheet: () => null,
    itemIcon: () => null,
    skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }),
    background: () => null, mapDisplayName: (map: string) => (map === 'prt_fild08' ? 'Prontera Field 08' : map)
  }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
vi.mock('../../ui/art.tsx', async () => ({
  ...(await vi.importActual('../../ui/art.tsx')),
  useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} })
}))

import { placeOf } from '@ro-idle/game-core'
import { mapPlaceName } from '../../data/map-names.ts'
import { partyStateTag } from '../fight/home-view.ts'
import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { dispatchRosterFixture } from '../../store/roster-fixture.ts'
import { Roster } from '../roster/Roster.tsx'
import { PartyTabScreen } from './PartyTabScreen.tsx'

const data = getGameData()
const make = (name: string): Command => ({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 0 } })

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  runtime.routes.length = 0
  for (const name of ['Ann', 'Bob']) dispatchRosterFixture(runtime.store, make(name))
  runtime.store.getState().dispatch({ kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' })
})
afterEach(cleanup)

const state = () => runtime.store!.getState().state
const click = (testId: string) => fireEvent.click(screen.getByTestId(testId))

describe('Party tab (stage 4 Task 9)', () => {
  it('applies saved parties only after MoveConfirm permits members leaving a fight', () => {
    runtime.store!.getState().dispatch({ kind: 'saveParty', partyId: 'p1', name: 'Team' })
    for (let n = 0; n < 2_000 && state().parties.p1?.encounter === null; n++) runtime.store!.getState().step(500)
    expect(state().parties.p1?.encounter).not.toBeNull()
    render(<PartyTabScreen />)
    click('party-row-p2')
    fireEvent.click(screen.getByRole('button', { name: 'Apply Team' }))
    expect(screen.getByText('Lose the fight?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(state().characters.c1!.partyId).toBe('p1')
    fireEvent.click(screen.getByRole('button', { name: 'Apply Team' }))
    fireEvent.click(screen.getByRole('button', { name: 'Move' }))
    expect(state().characters.c1!.partyId).toBe('p2')
    expect(state().parties.p2!.members).toEqual(['c2', 'c1'])
  })
  it('lists the parties with the map as readable name + code; a held party reads red and can be resumed', () => {
    const before = state()
    runtime.store!.getState().replaceState({ ...before, parties: { ...before.parties, p2: { ...before.parties.p2!, activity: { kind: 'held', reason: 'wipes' } } } })
    render(<PartyTabScreen />)
    expect(screen.getByTestId('party-row-p1').textContent).toContain(mapPlaceName(placeOf(state().parties.p1!, state().clockMs)))
    expect(screen.getByTestId('party-row-p2').textContent).toContain('Held')
    click('party-row-p2')
    click('resume')
    expect(runtime.commands).toEqual([{ kind: 'resumeParty', partyId: 'p2' }])
    expect(state().parties.p2?.activity.kind).not.toBe('held')
  })

  it('shows one card per party: name, place, state tag, exp/h and the wipe streak', () => {
    const before = state()
    runtime.store!.getState().replaceState({ ...before, parties: { ...before.parties, p2: { ...before.parties.p2!, wipeStreak: 2 } } })
    render(<PartyTabScreen />)
    const p1 = screen.getByTestId('party-row-p1').textContent!
    expect(p1).toContain(state().parties.p1!.name)
    expect(p1).toContain(mapPlaceName(placeOf(state().parties.p1!, state().clockMs)))
    expect(p1).toContain(partyStateTag(state().parties.p1!, data).text)
    expect(p1).toContain('Measuring')
    expect(p1).not.toContain('wipe')
    expect(screen.getByTestId('party-row-p2').textContent).toContain('2 wipes in a row')
  })

  it('shows measured exp/h on a card (background rates for a party that is not watched)', () => {
    const before = state()
    const p2 = before.parties.p2!
    const background = { ...(p2.background as object), rates: { measuredAtMs: 1, expPerHour: { c2: { base: 1234, job: 600 } }, killsPerHour: { c2: 80 } } }
    runtime.store!.getState().replaceState({ ...before, parties: { ...before.parties, p2: { ...p2, background } as unknown as typeof p2 } })
    render(<PartyTabScreen />)
    expect(screen.getByTestId('party-row-p2').textContent).toContain('1,234 base exp/h')
  })

  it('with no party shows the empty state, whose New party action makes one and opens it', () => {
    const before = state()
    runtime.store!.getState().replaceState({ ...before, parties: {} })
    render(<PartyTabScreen />)
    expect(screen.getByText('No party yet')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New party' }))
    expect(runtime.commands.at(-1)).toEqual({ kind: 'createParty', name: 'Party 1' })
  })

  it('has no standing loss warning on a party page, and keeps the Town button', () => {
    render(<PartyTabScreen />)
    click('party-row-p1')
    expect(screen.queryByText(/loses that fight/i)).toBeNull()
    expect(screen.getByTestId('party-town')).toBeTruthy()
  })

  it('has no sub-tabs: the party list shows at once (Roster moved to Character, Task 4.1)', () => {
    render(<PartyTabScreen />)
    expect(screen.queryAllByRole('tab')).toEqual([])
    expect(screen.queryByText('Roster')).toBeNull()
    expect(screen.getByTestId('party-row-p1')).toBeTruthy()
  })

  it('creates a party, renames it, adds and removes a member, switches Kafra and disbands it', () => {
    render(<PartyTabScreen />)
    fireEvent.change(screen.getByTestId('new-party-name'), { target: { value: 'Farmers' } })
    click('create-party')
    expect(runtime.commands.at(-1)).toEqual({ kind: 'createParty', name: 'Farmers' })
    expect(screen.queryByTestId('party-row-p3')).toBeNull()

    fireEvent.change(screen.getByTestId('party-name'), { target: { value: 'Hunters' } })
    click('rename')
    expect(runtime.commands.at(-1)).toEqual({ kind: 'renameParty', partyId: 'p3', name: 'Hunters' })
    expect(state().parties.p3?.name).toBe('Hunters')

    click('add-member')
    click('pick-c2')
    expect(runtime.commands.at(-1)).toEqual({ kind: 'assignToParty', characterId: 'c2', partyId: 'p3' })
    expect(state().parties.p3?.members).toEqual(['c2'])

    const kafra = state().parties.p3!.useKafra
    click('kafra')
    expect(runtime.commands.at(-1)).toEqual({ kind: 'setPartyOptions', partyId: 'p3', useKafra: !kafra })

    click('disband')
    fireEvent.click(screen.getByRole('button', { name: 'Disband' }))
    expect(runtime.commands.at(-1)).toEqual({ kind: 'disbandParty', partyId: 'p3' })
    expect(state().parties.p3).toBeUndefined()
    // Back on the list.
    expect(screen.getByTestId('party-row-p1')).toBeTruthy()
  })

  it('Choose map opens the map sheet for that party without changing the watched one; Watch sends no command', () => {
    render(<PartyTabScreen />)
    click('party-row-p2')
    click('choose-map')
    // Task 3.3: the map sheet, not the Map page, for p2 (Bob's own party).
    expect(screen.getByTestId('map-sheet-panel')).toBeTruthy()
    expect(screen.getByText(`Where should ${state().parties.p2!.name} go?`)).toBeTruthy()
    expect(screen.getByTestId('map-search')).toBeTruthy()
    expect(runtime.store!.getState().watchPartyId).toBe('p1')
    // Closed, the page of p2 is still there.
    fireEvent.click(screen.getByTestId('map-sheet-scrim'))
    expect(screen.queryByTestId('map-sheet-panel')).toBeNull()
    click('watch')
    expect(runtime.store!.getState().watchPartyId).toBe('p2')
    expect(runtime.commands).toEqual([])
  })

  it('asks before moving a member out of a party that is fighting (the fight is lost)', () => {
    // Play the watched party until a fight is on.
    for (let n = 0; n < 2_000 && state().parties.p1?.encounter === null; n++) runtime.store!.getState().step(500)
    expect(state().parties.p1?.encounter).not.toBeNull()
    render(<PartyTabScreen />)
    click('party-row-p1')
    click('remove-c1')
    expect(runtime.commands).toEqual([])
    expect(screen.getByText(/^Moving Ann loses the running fight of .*death penalty/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Move' }))
    expect(runtime.commands).toEqual([{ kind: 'assignToParty', characterId: 'c1', partyId: null }])
  })

  it('moves a character into a fighting party without asking (joining loses nothing)', () => {
    for (let n = 0; n < 2_000 && state().parties.p1?.encounter === null; n++) runtime.store!.getState().step(500)
    const encounter = state().parties.p1?.encounter
    expect(encounter).not.toBeNull()
    render(<PartyTabScreen />)
    click('party-row-p1')
    click('add-member')
    click('pick-c2')
    expect(runtime.commands).toEqual([{ kind: 'assignToParty', characterId: 'c2', partyId: 'p1' }])
    expect(screen.queryByText(/loses/i, { selector: '[role="dialog"] *' })).toBeNull()
    expect(state().parties.p1?.members).toEqual(['c1', 'c2'])
    expect(state().parties.p1?.encounter).toEqual(encounter)
  })
})

describe('Party page restock', () => {
  it('shows each member restock as a short line and edits it in place with setRestock', () => {
    runtime.store!.getState().dispatch({ kind: 'setRestock', characterId: 'c1', rules: [{ itemId: 501, amount: 20 }, { itemId: 601, amount: 5 }] })
    runtime.commands.length = 0
    render(<PartyTabScreen />)
    click('party-row-p1')
    expect(screen.getByTestId('restock-member-c1').textContent).toContain('Red Potion ×20, Fly Wing ×5')
    expect(screen.queryByTestId('restock-501')).toBeNull()
    click('restock-member-c1')
    click('remove-restock-601')
    expect(runtime.commands).toEqual([{ kind: 'setRestock', characterId: 'c1', rules: [{ itemId: 501, amount: 20 }] }])
    expect(screen.getByTestId('restock-member-c1').textContent).toContain('Red Potion ×20')
    expect(screen.getByTestId('restock-member-c1').textContent).not.toContain('Fly Wing')
    // Collapses again.
    click('restock-member-c1')
    expect(screen.queryByTestId('remove-restock-501')).toBeNull()
  })
})

describe('Roster (stage 4 Task 9; shown in the Character switcher since Task 4.1)', () => {
  it('shows the characters, the free and locked slots, buys a slot and opens creation from a free one', () => {
    render(<Roster />)
    expect(screen.getByTestId('roster-c1').textContent).toContain('Ann')
    expect(screen.getAllByTestId('roster-open')).toHaveLength(10)
    expect(screen.getAllByTestId('roster-locked')).toHaveLength(17)
    expect(screen.getByTestId('roster-buyable').textContent).toContain('1,000,000 z')

    click('buy-slot')
    expect(screen.getByText(/the purse holds only 0 z/)).toBeTruthy()
    expect(runtime.commands).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Buy for 1,000,000 z' }))
    expect(runtime.commands).toEqual([{ kind: 'buySlot' }])
    expect(state().account.slots).toBe(12) // not enough zeny: refused, nothing changed

    runtime.store!.getState().dispatch({ kind: 'setDebug', on: true })
    runtime.store!.getState().dispatch({ kind: 'debugGiveZeny', amount: 1_000_000 })
    click('buy-slot')
    expect(screen.getByText('A slot costs 1,000,000 z. Zeny left after: 0 z.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Buy for 1,000,000 z' }))
    expect(state().account.slots).toBe(13)

    // Creation opens only once a character is base level 30; until then the tile is disabled and says why.
    expect(screen.getAllByTestId('roster-open')[0]!.textContent).toContain('Needs base Lv 30')
    expect(screen.getAllByTestId('roster-open')[0]!.getAttribute('aria-label')).toBe('+ New. Reach base level 30 with a character first.')
    fireEvent.click(screen.getAllByTestId('roster-open')[0]!)
    expect(runtime.routes).toEqual([])
    const grown = state()
    act(() => runtime.store!.getState().replaceState({ ...grown, characters: { ...grown.characters, c1: { ...grown.characters.c1!, baseLevel: 30 } } }))
    fireEvent.click(screen.getAllByTestId('roster-open')[0]!)
    expect(runtime.routes).toEqual(['/create'])
  })

  it('moves a character to another party and deletes one only after its name is typed', () => {
    render(<Roster />)
    click('roster-c2')
    click('move-p1')
    expect(runtime.commands.at(-1)).toEqual({ kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    click('open-delete')
    const del = screen.getByRole('button', { name: 'Delete' })
    fireEvent.click(del)
    expect(state().characters.c2).toBeDefined()
    fireEvent.change(screen.getByTestId('delete-name'), { target: { value: 'Bob' } })
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(runtime.commands.at(-1)).toEqual({ kind: 'deleteCharacter', characterId: 'c2' })
    expect(state().characters.c2).toBeUndefined()
  })

  it('build plan editor: a preset, a step moved, and a copy from another character', () => {
    render(<Roster />)
    click('roster-c1')
    click('open-plan')
    fireEvent.click(screen.getByRole('tab', { name: 'Presets' }))
    click('plan-preset-mage')
    expect(runtime.commands.at(-1)).toEqual({ kind: 'setBuildPlan', characterId: 'c1', plan: buildPlanPreset('mage') })
    expect(state().characters.c1?.buildPlan).toEqual(buildPlanPreset('mage'))

    fireEvent.click(screen.getByRole('tab', { name: 'Steps' }))
    click('down-stats-0')
    const moved = state().characters.c1!.buildPlan.stats
    expect(moved[0]).toEqual(buildPlanPreset('mage')!.stats[1])
    expect(moved[1]).toEqual(buildPlanPreset('mage')!.stats[0])

    fireEvent.click(screen.getByRole('tab', { name: 'Copy from' }))
    click('copy-from-c2')
    expect(runtime.commands.at(-1)).toEqual({ kind: 'copyBuildPlan', fromCharacterId: 'c2', toCharacterId: 'c1' })
    expect(state().characters.c1?.buildPlan).toEqual(state().characters.c2?.buildPlan)
  })
})
