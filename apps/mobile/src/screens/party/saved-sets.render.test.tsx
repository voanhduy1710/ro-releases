// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Command, SkillRule } from '@ro-idle/game-core'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null, commands: [] as Command[] }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame: <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector),
    dispatch: (command: Command) => {
      runtime.commands.push(command)
      return runtime.store!.getState().dispatch(command)
    }
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null, itemIcon: () => null, mapDisplayName: (map: string) => map } }))

import { getGameData } from '../../data/game-data.ts'
import { useGame } from '../../store/use-game.ts'
import { createGameStore } from '../../store/game-store.ts'
import { dispatchRosterFixture } from '../../store/roster-fixture.ts'
import { LoadoutsPanel } from '../character/LoadoutsPanel.tsx'
import { SavedPartiesPanel } from './SavedPartiesPanel.tsx'

const state = () => runtime.store!.getState().state
const send = (command: Command) => expect(runtime.store!.getState().dispatch(command)).toBeNull()
const rule = (percent: number): SkillRule => ({ id: `r${percent}`, when: { kind: 'selfHpBelow', percent }, then: { kind: 'item', itemId: 501 } })
const SAVED = [rule(50)], NOW = [rule(50), rule(20)]
const question = 'Replace the skill rules?'
const press = (name: string) => act(() => { fireEvent.click(screen.getByRole('button', { name })) })
function Set1() { return <LoadoutsPanel character={useGame((s) => s.state.characters.c1!)} /> }

beforeEach(() => {
  runtime.store = createGameStore(getGameData(), 7)
  for (const name of ['Ann', 'Bob']) dispatchRosterFixture(runtime.store, { kind: 'createCharacter', name, gender: 'Female', hair: { style: 1, color: 0 } })
  send({ kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
  for (const characterId of ['c1', 'c2']) {
    send({ kind: 'setSkillRules', characterId, rules: SAVED })
    send({ kind: 'saveLoadout', characterId, name: 'Farm', includeRules: true })
  }
  send({ kind: 'saveParty', partyId: 'p1', name: 'Team', loadouts: { c1: 'Farm', c2: 'Farm' } })
  runtime.commands.length = 0
})
afterEach(cleanup)

it('Equip asks nothing while the rules are the saved ones, or the set holds none', () => {
  send({ kind: 'saveLoadout', characterId: 'c1', name: 'Gear' })
  render(<Set1 />)
  press('Equip Farm')
  send({ kind: 'setSkillRules', characterId: 'c1', rules: NOW })
  press('Equip Gear')
  expect(screen.queryByText(question)).toBeNull()
  expect(runtime.commands.map((c) => c.kind)).toEqual(['applyLoadout', 'applyLoadout'])
  expect(state().characters.c1!.skillRules).toEqual(NOW)
})

it('Equip asks before other rules are replaced: cancel, keep them, or use the saved ones', () => {
  send({ kind: 'setSkillRules', characterId: 'c1', rules: NOW })
  render(<Set1 />)
  press('Equip Farm')
  expect(screen.getByText(question)).toBeTruthy()
  expect(screen.getByText(/^Farm was saved with other skill rules than Ann has now\./)).toBeTruthy()
  press('Cancel')
  expect(runtime.commands).toEqual([])
  press('Equip Farm')
  press('Equip, keep the rules of now')
  expect(runtime.commands).toHaveLength(1)
  expect(state().characters.c1!.skillRules).toEqual(NOW)
  press('Equip Farm')
  press('Equip, use the saved rules')
  expect(state().characters.c1!.skillRules).toEqual(SAVED)
  expect(screen.queryByText(question)).toBeNull()
})

it('a saved party asks once and names only the members whose rules would change', () => {
  send({ kind: 'setSkillRules', characterId: 'c2', rules: NOW })
  render(<SavedPartiesPanel partyId="p1" />)
  press('Apply Team')
  expect(screen.getByText(/^Team was saved with other skill rules than Bob has now\./)).toBeTruthy()
  press('Cancel')
  send({ kind: 'setSkillRules', characterId: 'c1', rules: NOW })
  press('Apply Team')
  expect(screen.getByText(/than Ann and Bob have now\./)).toBeTruthy()
  press('Equip, keep the rules of now')
  expect(runtime.commands.map((c) => c.kind)).toEqual(['applySavedParty'])
  expect([state().characters.c1!.skillRules, state().characters.c2!.skillRules]).toEqual([NOW, NOW])
  press('Apply Team')
  press('Equip, use the saved rules')
  expect(screen.queryByText(question)).toBeNull()
  expect([state().characters.c1!.skillRules, state().characters.c2!.skillRules]).toEqual([SAVED, SAVED])
})

it('shows the pieces of a set with their refine and cards of now, and a piece that is gone', () => {
  send({ kind: 'setDebug', on: true })
  const before = state(), piece = { id: 'i900', itemId: 1201, refine: 4, cards: [] }
  const withPiece = (now: typeof piece | null) => {
    const pieces = { ...before.account.storage.pieces, ...(now === null ? {} : { i900: now }) }
    const c1 = { ...before.characters.c1!, loadouts: [{ name: 'Blade', equipment: { rightHand: piece }, ammo: null }] }
    runtime.store!.getState().replaceState({ ...before, account: { ...before.account, storage: { ...before.account.storage, pieces } }, characters: { ...before.characters, c1 } })
  }
  withPiece({ ...piece, refine: 5, cards: [4035] as never })
  render(<Set1 />)
  expect(screen.getByText(/^\+5 Knife \[3\] \(Hydra Card\)$/)).toBeTruthy()
  expect(screen.queryByText(/gone\)/)).toBeNull()
  act(() => withPiece(null))
  expect(screen.getByText(/^\+4 Knife \[3\] \(gone\)$/)).toBeTruthy()
})
