// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../data/asset-index.ts', () => ({ assetIndex: { uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 }) } }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
const unspent = vi.hoisted(() => ({ value: 0 }))
vi.mock('../store/use-game.ts', () => ({
  useGame: (selector: (store: unknown) => unknown) => selector({ state: { characters: { c1: { statPoints: unspent.value, skillPoints: 0 } } } })
}))
const online = vi.hoisted(() => ({ stop: null as unknown }))
vi.mock('../online/app-online.ts', () => ({ useOnlineStatus: (selector: (status: unknown) => unknown) => selector(online) }))

import { act } from '@testing-library/react'
import { saveStatus } from '../save/save-status.ts'
import { ShellTabBar } from './ShellTabBar.tsx'

afterEach(cleanup)

const props = {
  state: { index: 0, routes: [{ key: 'k1', name: 'fight' }] },
  navigateToTab: () => {}
}

describe('ShellTabBar', () => {
  it('badges the Character tab with the unspent points', () => {
    unspent.value = 7
    render(<ShellTabBar {...props} />)
    expect(screen.getByLabelText('Character, 7 new')).toBeTruthy()
  })
  it('shows no badge at 0', () => {
    unspent.value = 0
    render(<ShellTabBar {...props} />)
    expect(screen.getByLabelText('Character')).toBeTruthy()
  })
  it('marks the More tab while online saving has stopped, and only then', () => {
    online.stop = { kind: 'signedOut', told: true }
    const { rerender } = render(<ShellTabBar {...props} />)
    expect(screen.getByLabelText('More, online saving has stopped').textContent).toContain('!')
    online.stop = null
    rerender(<ShellTabBar {...props} />)
    expect(screen.getByLabelText('More').textContent).not.toContain('!')
  })
  it('marks the More tab while the game cannot be saved on this device', () => {
    render(<ShellTabBar {...props} />)
    act(() => saveStatus.setState({ lastProblem: 'The game could not be saved.' }))
    expect(screen.getByLabelText('More, the game is not being saved').textContent).toContain('!')
    act(() => saveStatus.setState({ lastProblem: null }))
    expect(screen.getByLabelText('More')).toBeTruthy()
  })
})
