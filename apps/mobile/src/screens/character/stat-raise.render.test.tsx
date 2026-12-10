// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Character } from '@ro-idle/game-core'

vi.mock('../../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))

import { StatRaiseButtons } from './StatRaiseButtons.tsx'
import { createCharacter } from '@ro-idle/game-core'

afterEach(cleanup)

function hero(statPoints: number): Character {
  return { ...createCharacter({ id: 'c1', name: 'Tester', gender: 'Male', hair: { style: 1, color: 0 } }), statPoints }
}

describe('StatRaiseButtons', () => {
  it('draws six buttons, each at least 44 dp high, with label and cost', () => {
    render(<StatRaiseButtons character={hero(48)} perPress={1} onRaise={() => {}} />)
    for (const stat of ['str', 'agi', 'vit', 'int', 'dex', 'luk']) {
      const button = screen.getByTestId(`raise-${stat}`)
      expect(Number.parseInt(button.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
      expect(button.textContent).toContain(`${stat.toUpperCase()} +`)
      expect(button.textContent).toContain('costs 2')
    }
    expect(screen.getByLabelText('Raise STR, costs 2')).toBeTruthy()
  })
  it('calls onRaise with the stat when tapped, and not when disabled', () => {
    const calls: string[] = []
    const view = render(<StatRaiseButtons character={hero(48)} perPress={1} onRaise={(stat) => calls.push(stat)} />)
    fireEvent.click(screen.getByTestId('raise-str'))
    expect(calls).toEqual(['str'])
    view.rerender(<StatRaiseButtons character={hero(0)} perPress={1} onRaise={(stat) => calls.push(stat)} />)
    expect(screen.getByTestId('raise-str').getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(screen.getByTestId('raise-str'))
    expect(calls).toEqual(['str'])
  })
  it('shows the x10 count in the label', () => {
    render(<StatRaiseButtons character={hero(48)} perPress={10} onRaise={() => {}} />)
    expect(screen.getByTestId('raise-str').textContent).toContain('STR +10')
  })
  it('shows no x10 in the label at x1', () => {
    render(<StatRaiseButtons character={hero(48)} perPress={1} onRaise={() => {}} />)
    expect(screen.getByTestId('raise-str').textContent).not.toContain('+10')
  })
})
