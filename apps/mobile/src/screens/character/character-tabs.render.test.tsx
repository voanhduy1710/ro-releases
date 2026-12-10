// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const hero = vi.hoisted(() => ({ statPoints: 4, skillPoints: 0 }))
vi.mock('../../store/use-game.ts', () => {
  const state = () => ({ characters: { c1: { id: 'c1', name: 'Tester', ...hero } } })
  return {
    useGame: (selector: (store: unknown) => unknown) => selector({ state: state(), data: {} }),
    useCharacter: () => ({ id: 'c1', name: 'Tester', ...hero })
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))
vi.mock('../fight/member-view.ts', () => ({ jobName: () => 'Novice' }))
vi.mock('./StatusTab.tsx', () => ({ StatusTab: () => null }))
vi.mock('./CharacterSwitcher.tsx', () => ({ CharacterSwitcher: () => null }))
vi.mock('./EquipmentTab.tsx', () => ({ EquipmentTab: () => null }))
vi.mock('./SkillsTab.tsx', () => ({ SkillsTab: () => null }))
vi.mock('./RulesTab.tsx', () => ({ RulesTab: () => null }))
vi.mock('./CompanionsTab.tsx', () => ({ CompanionsTab: () => null }))

import { CharacterScreen } from './CharacterScreen.tsx'

afterEach(cleanup)

describe('Character sub-tabs', () => {
  it('badge Status with status points and Skills with skill points', () => {
    hero.statPoints = 4
    hero.skillPoints = 2
    render(<CharacterScreen />)
    expect(screen.getByLabelText('Status, 4 new')).toBeTruthy()
    expect(screen.getByLabelText('Skills, 2 new')).toBeTruthy()
    expect(screen.getByLabelText('Equipment')).toBeTruthy()
  })
  it('show no badge with no points', () => {
    hero.statPoints = 0
    hero.skillPoints = 0
    render(<CharacterScreen />)
    expect(screen.getByLabelText('Status')).toBeTruthy()
    expect(screen.getByLabelText('Skills')).toBeTruthy()
  })
})
