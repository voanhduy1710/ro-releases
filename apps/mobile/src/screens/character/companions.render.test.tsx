// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EMBRYO_ITEM_ID, newHomunculus, type Command } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[] }))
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
// The switcher's roster sheet links to character creation.
vi.mock('expo-router', () => ({ useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, canGoBack: () => false }) }))
vi.mock('../../ui/art.tsx', async () => ({ ...(await vi.importActual('../../ui/art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { CharacterScreen } from './CharacterScreen.tsx'

const data = getGameData()
const store = () => runtime.store!.getState()
const give = (command: Command) => expect(store().dispatch(command)).toBeNull()
const PORING = 1002
const UNRIPE_APPLE = 619

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.commands.length = 0
  give({ kind: 'createCharacter', name: 'Ally', gender: 'Male', hair: { style: 1, color: 0 } })
  give({ kind: 'setDebug', on: true })
  give({ kind: 'debugGiveZeny', amount: 100_000 })
})
afterEach(cleanup)

function openAllies() {
  render(<CharacterScreen />)
  fireEvent.click(screen.getByRole('tab', { name: /^Allies/ }))
}

describe('Character screen: Allies (pet, homunculus, mercenary)', () => {
  it('keeps the other tabs and shows the three windows', () => {
    openAllies()
    for (const tab of ['Status', 'Equipment', 'Skills', 'Rules']) expect(screen.getByRole('tab', { name: new RegExp('^' + tab) })).toBeTruthy()
    expect(screen.getByText('Pet')).toBeTruthy()
    expect(screen.getByText('Homunculus')).toBeTruthy()
    expect(screen.getByText('Mercenary')).toBeTruthy()
    expect(screen.getByText(/Only an Alchemist or Creator/)).toBeTruthy()
  })

  it('hire sends hireMercenary; the window then shows the contract; dismiss asks first', () => {
    give({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 20 })
    openAllies()
    fireEvent.click(screen.getByTestId('mercenary-hire'))
    expect(runtime.commands).toEqual([{ kind: 'hireMercenary', characterId: 'c1', type: 'Archer', grade: 1, autoRenew: true }])
    expect(store().state.characters.c1?.mercenary).not.toBeNull()
    expect(screen.getByTestId('mercenary').textContent).toMatch(/30 min left/)
    // Its skills, read only, at its row's level: Archer 1 knows Double Strafe 2 and Auto Berserk 1 (mercenary_db.yml).
    expect(screen.getByTestId('mercenary-skill-8207').textContent).toMatch(/Double Strafe.*Level 2/)
    expect(screen.getByTestId('mercenary-skill-8233').textContent).toMatch(/Level 1/)
    expect(screen.queryByTestId('mercenary-learn-8207')).toBeNull()

    fireEvent.click(screen.getByTestId('mercenary-dismiss'))
    expect(runtime.commands).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Yes, dismiss' }))
    expect(runtime.commands[1]).toEqual({ kind: 'dismissMercenary', characterId: 'c1' })
    expect(store().state.characters.c1?.mercenary ?? null).toBeNull()
  })

  it('shows a hire refusal (base level) in the engine words', () => {
    openAllies()
    fireEvent.click(screen.getByRole('button', { name: 'Lancer' }))
    fireEvent.click(screen.getByRole('button', { name: '9' }))
    fireEvent.click(screen.getByLabelText('Renew by itself'))
    expect(screen.getByText(/Needs base level 90 · 63,000 zeny · 300 loyalty/)).toBeTruthy()
    // The grade's skills before hiring (MER_LANCER09: Brandish Spear 10, Auto Guard 7, Defending Aura 3).
    expect(screen.getByTestId('mercenary-offer-skills').textContent).toMatch(/^Skills: .+ 10 · .+ 7 · .+ 3$/)
    fireEvent.click(screen.getByTestId('mercenary-hire'))
    expect(runtime.commands).toEqual([{ kind: 'hireMercenary', characterId: 'c1', type: 'Lancer', grade: 9, autoRenew: false }])
    expect(store().state.characters.c1?.mercenary ?? null).toBeNull()
    expect(screen.getAllByText(/Grade 9 needs/).length).toBeGreaterThan(0)
  })

  it('orders and cancels a taming (orderTame, cancelTame)', () => {
    give({ kind: 'debugGiveItem', itemId: UNRIPE_APPLE, amount: 1 })
    openAllies()
    fireEvent.click(screen.getByTestId(`tame-${PORING}`))
    expect(runtime.commands).toEqual([{ kind: 'orderTame', characterId: 'c1', mobId: PORING }])
    expect(store().state.account.tameOrders).toEqual([{ mobId: PORING, characterId: 'c1' }])
    fireEvent.click(screen.getByTestId(`tame-cancel-${PORING}`))
    expect(runtime.commands[1]).toEqual({ kind: 'cancelTame', mobId: PORING })
    expect(store().state.account.storage.stacks[UNRIPE_APPLE]).toBe(1)
  })

  it('takes a pet out and puts it back (assignPet)', () => {
    const before = store().state
    store().replaceState({
      ...before,
      account: { ...before.account, pets: { pet1: { id: 'pet1', mobId: PORING, name: 'Poring', intimacy: 250, hunger: 100, accessory: false, nextHungerAtMs: null, upkeepStopped: null } } }
    })
    openAllies()
    fireEvent.click(screen.getByTestId('pet-take-pet1'))
    expect(runtime.commands).toEqual([{ kind: 'assignPet', characterId: 'c1', petId: 'pet1' }])
    expect(screen.getByTestId('pet-out').textContent).toMatch(/250 \/ 1,000 \(loyal from 910\)/)
    fireEvent.click(screen.getByTestId('pet-egg'))
    expect(runtime.commands[1]).toEqual({ kind: 'assignPet', characterId: 'c1', petId: null })
    expect(store().state.characters.c1?.petId ?? null).toBeNull()
  })

  it('an Alchemist with the skills creates a homunculus (createHomunculus); Evolve shows the refusal', () => {
    give({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 50, jobLevel: 30, job: 'Alchemist' })
    // Bioethics (238) and Call Homunculus (243) are quest skills: put straight into the state.
    const before = store().state
    const c1 = before.characters.c1!
    store().replaceState({ ...before, characters: { ...before.characters, c1: { ...c1, skills: { ...c1.skills, 238: 1, 243: 1 } } } })
    give({ kind: 'debugGiveItem', itemId: EMBRYO_ITEM_ID, amount: 1 })
    openAllies()
    fireEvent.click(screen.getByTestId('homunculus-create'))
    expect(runtime.commands).toEqual([{ kind: 'createHomunculus', characterId: 'c1' }])
    expect(store().state.characters.c1?.homunculus).not.toBeNull()
    expect(screen.getByTestId('homunculus').textContent).toMatch(/Intimacy21\.00/)
    fireEvent.click(screen.getByTestId('homunculus-evolve'))
    expect(runtime.commands).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Yes, evolve' }))
    expect(runtime.commands[1]).toEqual({ kind: 'evolveHomunculus', characterId: 'c1' })
    expect(store().state.characters.c1?.homunculus?.evolved).toBe(false)
  })

  it('lists the homunculus skill tree and learns a level with Learn (learnHomunculusSkill)', () => {
    const before = store().state
    const c1 = before.characters.c1!
    const lif = data.homunculus.kinds.find((kind) => kind.class === 'Lif')!
    const h = newHomunculus(lif, 0)
    store().replaceState({ ...before, characters: { ...before.characters, c1: { ...c1, job: 'Alchemist', homunculus: { ...h, skillPoints: 1 } } } })
    openAllies()
    expect(screen.getByTestId('homunculus').textContent).toMatch(/Skills · 1 skill point/)
    // Healing Touch first; Mental Charge needs evolution; Urgent Escape says why it does nothing in fights.
    expect(screen.getByTestId('homunculus-skill-8004').textContent).toMatch(/Needs the homunculus evolved/)
    expect(screen.getByTestId('homunculus-skill-8002').textContent).toMatch(/Not used in fights/)
    expect(screen.getByTestId('homunculus-skill-8003').textContent).toMatch(/Needs Healing Touch 5/)
    fireEvent.click(screen.getByTestId('homunculus-learn-8001'))
    expect(runtime.commands).toEqual([{ kind: 'learnHomunculusSkill', characterId: 'c1', skillId: 8001 }])
    expect(store().state.characters.c1?.homunculus).toMatchObject({ skills: { 8001: 1 }, skillPoints: 0 })
    expect(screen.getByTestId('homunculus-skill-8001').textContent).toMatch(/1 \/ 5/)
    expect(screen.getByTestId('homunculus').textContent).toMatch(/Skills · 0 skill points/)
  })
  it('a dead homunculus cannot learn: Learn is disabled with the reason, and the engine refuses too', () => {
    const before = store().state
    const c1 = before.characters.c1!
    const lif = data.homunculus.kinds.find((kind) => kind.class === 'Lif')!
    const h = newHomunculus(lif, 0)
    store().replaceState({ ...before, characters: { ...before.characters, c1: { ...c1, job: 'Alchemist', homunculus: { ...h, skillPoints: 1, alive: false } } } })
    openAllies()
    expect(screen.getByTestId('homunculus-skill-8001').textContent).toMatch(/Cannot learn while dead/)
    expect((screen.getByTestId('homunculus-learn-8001') as HTMLButtonElement).disabled).toBe(true)
    expect(store().dispatch({ kind: 'learnHomunculusSkill', characterId: 'c1', skillId: 8001 })).not.toBeNull()
    expect(store().state.characters.c1?.homunculus).toMatchObject({ skills: {}, skillPoints: 1 })
  })
})
