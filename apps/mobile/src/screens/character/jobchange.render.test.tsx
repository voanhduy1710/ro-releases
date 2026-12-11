// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyBackground, farmSpots, jobChangeRows, jobChangeTable, type Command } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[], refuse: null as Command['kind'] | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame,
    useCharacter: (id: string) => useGame((store) => store.state.characters[id]),
    useParty: (id: string) => useGame((store) => store.state.parties[id]),
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      if (runtime.refuse === command.kind) return { kind: 'invalidInput', field: 'test', message: 'Refused for the test.' }
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: {
    bodySheet: () => null, headSheet: () => null, bodyColors: () => [0, 1, 2], hairColors: () => [0, 1], monsterSheet: () => null, itemIcon: () => null, skillIcon: () => null,
    uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }), background: () => null, mapDisplayName: (map: string) => map
  }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))
// F6: a spy on itemHint that calls through, to count how often the card works out the hints.
const hintSpy = vi.hoisted(() => ({ calls: 0 }))
vi.mock('./job-change-view.ts', async () => {
  const actual = await vi.importActual<typeof import('./job-change-view.ts')>('./job-change-view.ts')
  return { ...actual, itemHint: (...args: Parameters<typeof actual.itemHint>) => { hintSpy.calls++; return actual.itemHint(...args) } }
})
// The switcher's roster sheet links to character creation.
vi.mock('expo-router', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => false }) }))
vi.mock('../../ui/art.tsx', async () => ({ ...(await vi.importActual('../../ui/art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))

import { checklist } from './job-change-view.ts'
import { difficultyOn } from '../map/map-rows.ts'
import { hideToast, toastStore } from '../../ui/toast-store.ts'
import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { CharacterScreen } from './CharacterScreen.tsx'
import { TownButton } from '../travel/TownButton.tsx'

const data = getGameData()
const store = () => runtime.store!.getState()
const give = (command: Command) => expect(store().dispatch(command)).toBeNull()
const row = (toJob: string) => jobChangeTable(data).find((r) => r.toJob === toJob)!

/** A Swordman at job level 42 with no skill points left (the debug command grants them; the card asks for none). */
function swordman() {
  give({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 51, jobLevel: 42, job: 'Swordman' })
  const state = store().state
  runtime.store!.setState({ state: { ...state, characters: { ...state.characters, c1: { ...state.characters.c1!, skillPoints: 0 } } } })
}
const giveAll = (toJob: string, except?: number) => {
  for (const item of row(toJob).items) if (item.itemId !== except) give({ kind: 'debugGiveItem', itemId: item.itemId, amount: item.amount })
}

beforeEach(() => {
  runtime.refuse = null
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  give({ kind: 'createCharacter', name: 'Bran', gender: 'Male', hair: { style: 1, color: 0 } })
  give({ kind: 'setDebug', on: true })
  give({ kind: 'debugGiveZeny', amount: 2_000_000 })
})
afterEach(cleanup)

describe('Status: job change card', () => {
  it('offers Knight and Crusader with item rows; Start waits for the items, then asks and sends', () => {
    swordman()
    giveAll('Knight', 1057)
    giveAll('Crusader')
    render(<CharacterScreen />)
    expect(screen.getByText('Bran · Swordman · base level 51 · job level 42 / 50')).toBeTruthy()
    expect(screen.getByText(/^Knight · .* · \d of \d done$/)).toBeTruthy()
    expect(screen.getByText(/^Crusader · .* · \d of \d done$/)).toBeTruthy()
    fireEvent.click(screen.getByTestId('job-line-Knight'))
    expect(screen.getAllByText('Moth Dust').length).toBeGreaterThan(0)
    expect(screen.getByText(/Missing: Moth Dust ×5/)).toBeTruthy()
    expect((screen.getByTestId('start-Knight') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('job-line-Crusader'))
    expect((screen.getByTestId('start-Crusader') as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByTestId('job-line-Knight'))

    act(() => give({ kind: 'debugGiveItem', itemId: data.itemByName('Moth_Dust')!.id, amount: 5 }))
    expect((screen.getByTestId('start-Knight') as HTMLButtonElement).disabled).toBe(false)

    fireEvent.click(screen.getByTestId('job-line-Crusader'))
    expect(screen.queryByTestId('start-Knight')).toBeNull()
    fireEvent.click(screen.getByTestId('start-Crusader'))
    expect(runtime.commands.some((c) => c.kind === 'startJobChange')).toBe(false)
    expect(screen.getByText(/Taken now from the storage/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Start \(4 h\)$/ }))
    expect(runtime.commands.at(-1)).toEqual({ kind: 'startJobChange', characterId: 'c1', toJob: 'Crusader' })
    expect(store().state.characters.c1?.jobChange?.toJob).toBe('Crusader')

    expect(screen.getByTestId('job-change-waiting').textContent).toMatch(/Becoming a Crusader/)
    expect(screen.getByTestId('job-change-waiting').textContent).toMatch(/4 h left/)
    expect(screen.queryByTestId('job-line-Knight')).toBeNull()
  })

  it('a refused Start shows the refusal on the question own line, with no toast, and the question stays open', () => {
    swordman()
    giveAll('Crusader')
    render(<CharacterScreen />)
    fireEvent.click(screen.getByTestId('job-line-Crusader'))
    fireEvent.click(screen.getByTestId('start-Crusader'))
    runtime.refuse = 'startJobChange'
    hideToast()
    fireEvent.click(screen.getByRole('button', { name: /^Start \(4 h\)$/ }))
    expect(toastStore.getState().current).toBeNull()
    expect(screen.getAllByText('Refused for the test.').length).toBeGreaterThan(0)
    expect(screen.getByText(/Taken now from the storage/)).toBeTruthy()
    runtime.refuse = null
    fireEvent.click(screen.getByRole('button', { name: /^Start \(4 h\)$/ }))
    expect(toastStore.getState().current).toMatchObject({ text: expect.stringMatching(/ starts the job change$/), tone: 'good' })
  })

  it('closes the question when its offer can no longer be paid, and does not bring it back later', () => {
    swordman()
    giveAll('Crusader')
    render(<CharacterScreen />)
    fireEvent.click(screen.getByTestId('job-line-Crusader'))
    fireEvent.click(screen.getByTestId('start-Crusader'))
    expect(screen.getByText(/Taken now from the storage/)).toBeTruthy()
    const setJobLevel = (jobLevel: number) => {
      const state = store().state
      act(() => runtime.store!.setState({ state: { ...state, characters: { ...state.characters, c1: { ...state.characters.c1!, jobLevel } } } }))
    }
    setJobLevel(30)
    expect(screen.queryByText(/Taken now from the storage/)).toBeNull()
    setJobLevel(42)
    expect(screen.queryByText(/Taken now from the storage/)).toBeNull()
    expect(runtime.commands.some((c) => c.kind === 'startJobChange')).toBe(false)
  })

  it('shows the Rebirth card to a Knight at 99 / 50', () => {
    give({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 99, jobLevel: 50, job: 'Knight' })
    render(<CharacterScreen />)
    fireEvent.click(screen.getByTestId('job-line-Novice_High'))
    expect(screen.getByText(/^Rebirth · (.* · )?\d of \d done$/)).toBeTruthy()
    expect(screen.getByText('A 2nd job (Knight)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Start Rebirth (8 h)' })).toBeTruthy()
    expect(screen.getByText(/After the wait:/)).toBeTruthy()
  })
})

describe('Status: choose a job (owner 2026-11-30)', () => {
  it('disables job choice outside town, then enables it and the Town city list in town without a loss confirmation', () => {
    const state = store().state
    runtime.store!.setState({ state: { ...state, parties: { ...state.parties, p1: { ...state.parties.p1!, location: 'prt_fild08', targetMap: 'prt_fild08' } } } })
    render(<><CharacterScreen /><TownButton partyId="p1" /></>)
    fireEvent.click(screen.getByTestId('job-line-Swordman'))
    expect((screen.getByTestId('choose-Swordman') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getAllByText('Go to a town first').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByTestId('choose-Swordman'))
    expect(runtime.commands).toHaveLength(0)
    act(() => runtime.store!.setState({ state }))
    expect((screen.getByTestId('town') as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByTestId('town'))
    for (const town of ['ayothaya', 'brasilis', 'gonryun', 'louyang', 'moscovia']) {
      expect(screen.getByTestId(`city-${town}`).getAttribute('aria-disabled')).not.toBe('true')
    }
    fireEvent.click(screen.getByTestId('city-ayothaya'))
    expect(store().state.parties.p1!.activity).toMatchObject({ kind: 'travelling', route: ['ayothaya'] })
    expect(screen.queryByText('Lose the fight?')).toBeNull()
  })

  it('shows Swordman training drops as 20 each, with source and reachable farming hints', () => {
    const state = store().state
    runtime.store!.setState({ state: { ...state, parties: { ...state.parties, p1: { ...state.parties.p1!, location: 'new_1-3', targetMap: 'new_1-3', town: 'new_1-1', activity: { kind: 'idle' } } } } })
    render(<CharacterScreen />)
    fireEvent.click(screen.getByTestId('job-line-Swordman'))
    // In the training ground the hints say to collect there before leaving (Swordman: 2 rows, Acolyte: 2 rows).
    expect(screen.getAllByText(/Novice training ground; collect before leaving/).length).toBeGreaterThanOrEqual(2)
    fireEvent.click(screen.getByTestId('choose-Swordman'))
    expect(store().state.parties.p1!.location).toBe('izlude')
    expect(screen.getAllByText('0 / 20')).toHaveLength(2)
    expect(screen.getAllByText('Jellopy').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Clover').length).toBeGreaterThan(0)
    // Left for good: no longer told to collect there.
    expect(screen.queryAllByText(/Novice training ground; collect before leaving/)).toHaveLength(0)
    expect(screen.getByTestId('hint-909').textContent).toContain('Farm ')
  })

  it('lets a Novice choose Archer: the party is warped to Payon and only the Archer checklist stays, with where to farm', () => {
    render(<CharacterScreen />)
    expect(screen.getByTestId('choose-job')).toBeTruthy()
    fireEvent.click(screen.getByTestId('job-line-Archer'))
    fireEvent.click(screen.getByTestId('choose-Archer'))
    expect(runtime.commands.at(-1)).toEqual({ kind: 'chooseJob', characterId: 'c1', toJob: 'Archer' })
    expect(store().state.parties.p1).toMatchObject({ town: 'payon', location: 'payon', targetMap: null })
    expect(screen.queryByTestId('choose-job')).toBeNull()
    expect(screen.getByText('Job change: Archer')).toBeTruthy()
    expect(screen.queryByText('Job change: Mage')).toBeNull()
    const trunk = data.itemByName('Tree_Of_Archer_3')!.id
    expect(screen.getByTestId(`hint-${trunk}`).textContent).toMatch(/Farm /)
    fireEvent.click(screen.getByTestId(`farm-${trunk}-pay_fild08`))
    expect(runtime.commands.at(-1)).toEqual({ kind: 'setPartyMap', partyId: 'p1', map: 'pay_fild08' })
    // Still in town while being served, so clearing is allowed. Once the party travels it is disabled.
    fireEvent.click(screen.getByTestId('choose-again'))
    expect(store().state.characters.c1?.jobGoal).toBeNull()
    expect(screen.getByTestId('choose-job')).toBeTruthy()
  })
})

describe('Status: one job card (task 4.4)', () => {
  it('shows one collapsed line per job, and a tap opens only that job', () => {
    render(<CharacterScreen />)
    const lines = screen.getAllByTestId(/^job-line-/)
    expect(lines).toHaveLength(6)
    expect(screen.getByText(/^Swordman · izlude · \d of \d done$/i)).toBeTruthy()
    expect(screen.queryAllByTestId(/^start-/)).toHaveLength(0)
    fireEvent.click(screen.getByTestId('job-line-Swordman'))
    expect(screen.getAllByTestId(/^start-/)).toHaveLength(1)
    expect(screen.getByTestId('start-Swordman')).toBeTruthy()
    fireEvent.click(screen.getByTestId('job-line-Mage'))
    expect(screen.getAllByTestId(/^start-/)).toHaveLength(1)
    expect(screen.getByTestId('start-Mage')).toBeTruthy()
    expect(screen.queryByTestId('start-Swordman')).toBeNull()
    fireEvent.click(screen.getByTestId('job-line-Mage'))
    expect(screen.queryByTestId('start-Mage')).toBeNull()
  })

  it('counts the met checklist lines in the progress text', () => {
    render(<CharacterScreen />)
    const rows = jobChangeRows(store().state.characters.c1!, data, store().state)
    const offer = rows.find((r) => r.row.toJob === 'Swordman')!
    const list = checklist(store().state.characters.c1!, offer, data, store().state)
    expect(screen.getByText(new RegExp(`^Swordman · izlude · ${list.filter((r) => r.ok).length} of ${list.length} done$`, 'i'))).toBeTruthy()
  })

  it('lists the easiest farm spot first with a difficulty tag', () => {
    render(<CharacterScreen />)
    fireEvent.click(screen.getByTestId('job-line-Archer'))
    fireEvent.click(screen.getByTestId('choose-Archer'))
    const trunk = data.itemByName('Tree_Of_Archer_3')!.id
    const hint = screen.getByTestId(`hint-${trunk}`)
    const maps = Array.from(hint.querySelectorAll('[data-testid^="farm-"]')).map((el) => el.getAttribute('data-testid')!.split('-').pop()!)
    const level = store().state.characters.c1!.baseLevel
    const order = ['easy', 'fair', 'hard', 'deadly']
    const rank = (m: string) => { const d = difficultyOn(data, m, level); return d === null ? 4 : order.indexOf(d) }
    // Exactly the safest two of every reachable spot, ties in chance order.
    const expected = farmSpots(data, trunk, 'payon', Infinity).map((s, i) => ({ map: s.map, i })).sort((x, y) => rank(x.map) - rank(y.map) || x.i - y.i).slice(0, 2).map((x) => x.map)
    expect(maps).toEqual(expected)
    expect(hint.textContent).toMatch(/Easy|Fair|Hard|Deadly/)
  })
})

describe('Status: Farm shortcut', () => {
  it('asks the lost-fight question first; nothing changes until Send', () => {
    render(<CharacterScreen />)
    fireEvent.click(screen.getByTestId('job-line-Archer'))
    fireEvent.click(screen.getByTestId('choose-Archer'))
    const before = store().state
    runtime.store!.setState({ state: { ...before, parties: { ...before.parties, p1: { ...before.parties.p1!, location: 'payon', targetMap: 'payon', activity: { kind: 'fighting', nextEncounterAtMs: null }, background: emptyBackground(1) } } } })
    runtime.commands.length = 0
    const trunk = data.itemByName('Tree_Of_Archer_3')!.id
    fireEvent.click(screen.getByTestId(`farm-${trunk}-pay_fild08`))
    expect(screen.getByText('Lose the fight?')).toBeTruthy()
    expect(runtime.commands.some((c) => c.kind === 'setPartyMap')).toBe(false)
    expect(store().state.parties.p1!.targetMap).toBe('payon')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(runtime.commands.at(-1)).toEqual({ kind: 'setPartyMap', partyId: 'p1', map: 'pay_fild08' })
  })
})

describe('Status: item hints are memoised (F6)', () => {
  it('a write to another character does not work the hints out again; moving the party does', () => {
    const start = store().state
    runtime.store!.setState({ state: { ...start, characters: { ...start.characters, c9: { ...start.characters.c1!, id: 'c9', name: 'Cara', partyId: null, equipment: {} } } } })
    render(<CharacterScreen />)
    fireEvent.click(screen.getByTestId('job-line-Archer'))
    fireEvent.click(screen.getByTestId('choose-Archer'))
    const trunk = data.itemByName('Tree_Of_Archer_3')!.id
    expect(screen.getByTestId(`hint-${trunk}`)).toBeTruthy()
    const other = 'c9'
    const before = hintSpy.calls
    for (let i = 1; i <= 3; i++) {
      const state = store().state
      const c = state.characters[other]!
      act(() => runtime.store!.setState({ state: { ...state, characters: { ...state.characters, [other]: { ...c, baseExp: c.baseExp + i, hp: Math.max(1, c.hp - 1) } } } }))
    }
    expect(hintSpy.calls).toBe(before)
    const state = store().state
    act(() => runtime.store!.setState({ state: { ...state, parties: { ...state.parties, p1: { ...state.parties.p1!, location: 'prontera', targetMap: 'prontera' } } } }))
    expect(hintSpy.calls).toBeGreaterThan(before)
    expect(screen.getByTestId(`hint-${trunk}`).textContent).toMatch(/Farm /)
  })
})

describe('Status: look card (stage 6 Task 8)', () => {
  it('offers the dyes the art has and sends setLook for a hair dye, a clothes dye and a style', () => {
    render(<CharacterScreen />)
    expect(screen.getByText('Look')).toBeTruthy()
    expect(screen.queryByTestId('look-hair-color-2')).toBeNull()
    fireEvent.click(screen.getByTestId('look-hair-color-1'))
    expect(runtime.commands.at(-1)).toEqual({ kind: 'setLook', characterId: 'c1', hairColor: 1 })
    fireEvent.click(screen.getByTestId('look-clothes-color-2'))
    expect(runtime.commands.at(-1)).toEqual({ kind: 'setLook', characterId: 'c1', clothesColor: 2 })
    expect(store().state.characters.c1).toMatchObject({ hair: { style: 1, color: 1 }, clothesColor: 2 })
  })
})
