// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildPlanPreset, buildPlanPresetIds, buildPlanPresets, type Command } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[] }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  const useGame = <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector)
  return {
    gameStore: { getState: () => runtime.store!.getState() }, useGame,
    useCharacter: (id: string) => useGame((store) => store.state.characters[id]),
    useParty: (id: string) => useGame((store) => store.state.parties[id]),
    dispatch: (command: Command) => { runtime.commands.push(command); return runtime.store!.getState().dispatch(command) }
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: false }) }))
vi.mock('../../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null, itemIcon: () => null, skillIcon: () => null } }))

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { hideToast, toastStore } from '../../ui/toast-store.ts'
import { AttentionCard } from './AttentionCard.tsx'
import { SpendSheet } from './SpendSheet.tsx'

const data = getGameData()
const hero = () => runtime.store!.getState().state.characters.c1!
function setHero(change: Partial<ReturnType<typeof hero>>): void {
  const before = runtime.store!.getState().state
  runtime.store!.getState().replaceState({ ...before, characters: { ...before.characters, c1: { ...before.characters.c1!, ...change } } })
}

beforeEach(() => {
  runtime.store = createGameStore(data, 7)
  runtime.store.getState().dispatch({ kind: 'createCharacter', name: 'Spender', gender: 'Male', hair: { style: 1, color: 0 } })
  runtime.commands.length = 0
})
afterEach(() => { cleanup(); hideToast() })

describe('SpendSheet', () => {
  it('drafts +3 STR without sending, then Apply sends three raiseStat in order and toasts', () => {
    const onClose = vi.fn()
    render(<SpendSheet characterId="c1" visible onClose={onClose} />)
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByTestId('raise-str'))
    expect(runtime.commands).toEqual([])
    expect(hero().stats.str).toBe(1)
    expect(screen.getByTestId('spend-value-str').textContent).toBe('4')
    fireEvent.click(screen.getByTestId('spend-apply'))
    expect(runtime.commands).toEqual([1, 2, 3].map(() => ({ kind: 'raiseStat', characterId: 'c1', stat: 'str' })))
    expect(hero().stats.str).toBe(4)
    expect(toastStore.getState().current?.text).toBe('Raised STR +3')
    expect(onClose).toHaveBeenCalled()
  })

  it('names every raised stat in the toast in draft order', () => {
    render(<SpendSheet characterId="c1" visible onClose={() => {}} />)
    fireEvent.click(screen.getByTestId('raise-dex'))
    fireEvent.click(screen.getByTestId('raise-str'))
    fireEvent.click(screen.getByTestId('raise-dex'))
    fireEvent.click(screen.getByTestId('spend-apply'))
    expect(runtime.commands.map((command) => (command as { stat: string }).stat)).toEqual(['dex', 'str', 'dex'])
    expect(toastStore.getState().current?.text).toBe('Raised DEX +2, STR +1')
  })

  it('Cancel discards the draft and sends nothing', () => {
    const onClose = vi.fn()
    const view = render(<SpendSheet characterId="c1" visible onClose={onClose} />)
    fireEvent.click(screen.getByTestId('raise-str'))
    fireEvent.click(screen.getByTestId('spend-cancel'))
    expect(onClose).toHaveBeenCalled()
    expect(runtime.commands).toEqual([])
    view.rerender(<SpendSheet characterId="c1" visible={false} onClose={onClose} />)
    view.rerender(<SpendSheet characterId="c1" visible onClose={onClose} />)
    expect(screen.getByTestId('spend-value-str').textContent).toBe('1')
  })

  it('takes a drafted point back with −, and counts remaining points from the draft', () => {
    render(<SpendSheet characterId="c1" visible onClose={() => {}} />)
    const start = hero().statPoints
    expect(screen.getByTestId('spend-remaining').textContent).toContain(String(start))
    fireEvent.click(screen.getByTestId('raise-str'))
    expect(screen.getByTestId('spend-remaining').textContent).toContain(String(start - 2))
    fireEvent.click(screen.getByTestId('lower-str'))
    expect(screen.getByTestId('spend-value-str').textContent).toBe('1')
    expect(screen.getByTestId('spend-remaining').textContent).toContain(String(start))
    expect(screen.getByTestId('lower-str').getAttribute('aria-disabled')).toBe('true')
  })

  it('×10 drafts only what the remaining points pay for, costs rising with the drafted value', () => {
    setHero({ statPoints: 25 })
    render(<SpendSheet characterId="c1" visible onClose={() => {}} />)
    fireEvent.click(screen.getByTestId('per-press-10'))
    fireEvent.click(screen.getByTestId('raise-str'))
    // STR 1→11 costs 2 each for 1..10 (20 points) — 25 pays for 10 raises at 2 and none at 3.
    expect(screen.getByTestId('spend-value-str').textContent).toBe('11')
    expect(screen.getByTestId('spend-remaining').textContent).toContain('5')
    expect(screen.getByTestId('spend-cost-str').textContent).toContain('3')
  })

  it('shows the derived preview for the draft', () => {
    render(<SpendSheet characterId="c1" visible onClose={() => {}} />)
    for (const name of ['ATK', 'MATK', 'HIT', 'FLEE', 'ASPD', 'HP']) expect(screen.getByTestId(`preview-${name}`)).toBeTruthy()
    const before = screen.getByTestId('preview-HIT').textContent
    fireEvent.click(screen.getByTestId('raise-dex'))
    expect(screen.getByTestId('preview-HIT').textContent).not.toBe(before)
    expect(screen.getByTestId('preview-HIT').textContent).toContain('→')
  })

  it('stops at the first refusal and shows its message in the sheet', () => {
    render(<SpendSheet characterId="c1" visible onClose={() => {}} />)
    fireEvent.click(screen.getByTestId('raise-str'))
    fireEvent.click(screen.getByTestId('raise-str'))
    // The points vanish between drafting and Apply.
    setHero({ statPoints: 2 })
    fireEvent.click(screen.getByTestId('spend-apply'))
    expect(runtime.commands.length).toBeLessThanOrEqual(2)
    expect(screen.getByTestId('spend-error')).toBeTruthy()
  })

  it('draws each + at least 44 dp', () => {
    render(<SpendSheet characterId="c1" visible onClose={() => {}} />)
    for (const stat of ['str', 'agi', 'vit', 'int', 'dex', 'luk']) {
      expect(Number.parseInt(screen.getByTestId(`raise-${stat}`).style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    }
  })
})

describe('AttentionCard', () => {
  it('shows the points and the empty plan with one button each', () => {
    render(<AttentionCard character={hero()} />)
    expect(screen.getByText(`${hero().statPoints} status points to spend`)).toBeTruthy()
    expect(screen.getByText('Build plan: none')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Spend' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Set a plan' })).toBeTruthy()
  })

  it('opens the Spend sheet from Spend', () => {
    render(<AttentionCard character={hero()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Spend' }))
    expect(screen.getByRole('dialog', { name: 'Spend points' })).toBeTruthy()
    expect(screen.getByTestId('raise-str')).toBeTruthy()
  })

  it('opens the build plan editor in a sheet', () => {
    render(<AttentionCard character={hero()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Set a plan' }))
    expect(screen.getByRole('dialog', { name: 'Build plan · Spender' })).toBeTruthy()
    expect(screen.getByText('Presets')).toBeTruthy()
  })

  it('names a preset plan and offers Edit', () => {
    const id = buildPlanPresetIds[0]!
    setHero({ buildPlan: buildPlanPreset(id)! })
    render(<AttentionCard character={{ ...hero(), statPoints: 5 }} />)
    expect(screen.getByText(`Build plan: ${buildPlanPresets[id].name}`)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy()
  })

  it('hides the points line with no points, keeping the plan line while no plan is set', () => {
    render(<AttentionCard character={{ ...hero(), statPoints: 0 }} />)
    expect(screen.queryByRole('button', { name: 'Spend' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Set a plan' })).toBeTruthy()
  })

  it('is hidden when there are no points and a plan is set', () => {
    const id = buildPlanPresetIds[0]!
    const view = render(<AttentionCard character={{ ...hero(), statPoints: 0, buildPlan: buildPlanPreset(id)! }} />)
    expect(view.container.textContent).toBe('')
  })
})
