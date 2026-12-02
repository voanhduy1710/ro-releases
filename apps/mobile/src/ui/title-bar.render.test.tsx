// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PixelRatio } from 'react-native'
import { TitleBar } from './TitleBar.tsx'
import { Window } from './Window.tsx'

vi.mock('./art.tsx', () => ({ useBoxSize: () => ({ size: null, onLayout: () => {} }) }))
vi.mock('./FrameArt.tsx', () => ({ NineSliceArt: () => null }))

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('owner reference title bar', () => {
  it('matches the exact owner colour order in the rendered rows', () => {
    render(<TitleBar title="Party" />)
    const rows = Array.from(screen.getByTestId('ro-title-bar').querySelectorAll<HTMLElement>('[data-testid^="ro-title-stripe-"]'))
    expect(rows).toHaveLength(16)
    expect(rows.map((row) => '#' + row.style.backgroundColor.match(/[\d.]+/g)!.slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase())).toMatchInlineSnapshot(`
      [
        "#8494CE",
        "#B5C6DE",
        "#B5BDE7",
        "#CED6EF",
        "#CED6EF",
        "#B5C6EF",
        "#9CADDE",
        "#A5BDE7",
        "#9CB5E7",
        "#BDCEF7",
        "#ADC6F7",
        "#CEDEFF",
        "#BDDEF7",
        "#DEF7FF",
        "#C6DEF7",
        "#D6EFFF",
      ]
    `)
  })

  it.each([1, 2, 3])('aligns every row to physical pixel boundaries at DPR %s', (dpr) => {
    vi.spyOn(PixelRatio, 'roundToNearestPixel').mockImplementation((dp) => Math.round(dp * dpr) / dpr)
    render(<TitleBar title="Party" />)
    const rows = Array.from(screen.getByTestId('ro-title-bar').querySelectorAll<HTMLElement>('[data-testid^="ro-title-stripe-"]'))
    rows.forEach((row, i) => {
      expect(row.style.top).toBe(`${i}px`)
      expect(row.style.height).toBe('1px')
      expect(Number.parseFloat(row.style.top) * dpr).toBe(i * dpr)
    })
  })

  it('keeps a compact title and black reference border with controls present', () => {
    render(<TitleBar title="LogOn"><button>Close</button></TitleBar>)
    expect(screen.getByTestId('ro-title-bar').style.height).toBe('17px')
    expect(screen.getByTestId('ro-title-bar').style.borderBottomWidth).toBe('1px')
    expect(screen.getByTestId('ro-title-bar').style.borderColor).toBe('rgba(0, 0, 0, 1.00)')
    expect(screen.getByText('LogOn').style.lineHeight).toBe('16px')
    expect(screen.getByText('LogOn').style.fontSize).toBe('12px')
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })

  it.each(['a', 'b'] as const)('uses the same compact fill in window look %s while keeping close usable', (variant) => {
    const close = vi.fn()
    render(<Window variant={variant} title="Settings" onClose={close}><div>Window contents</div></Window>)
    expect(screen.getByTestId('ro-title-bar').style.height).toBe('17px')
    expect(screen.getByTestId('ro-title-container').style.height).toBe('44px')
    const button = screen.getByRole('button', { name: 'Close' })
    expect(getComputedStyle(button).height).toBe('44px')
    expect(getComputedStyle(button).width).toBe('44px')
    fireEvent.click(button)
    expect(close).toHaveBeenCalledOnce()
  })
})
