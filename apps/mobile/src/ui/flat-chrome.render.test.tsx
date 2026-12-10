// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../data/asset-index.ts', () => ({ assetIndex: {
  itemIcon: () => null, skillIcon: () => null,
  uiPiece: (name: string) => ({ source: { uri: `https://assets.invalid/${name}.png` }, width: 4, height: 4 })
} }))
vi.mock('./art.tsx', async () => ({ ...(await vi.importActual('./art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))

import { Button } from './Button.tsx'
import { FlatKitSection } from './KitSection.tsx'
import { PopupFrame } from './Popup.tsx'
import { Scroller } from './Scroller.tsx'
import { TabBar } from './TabBar.tsx'
import { Text } from './Text.tsx'
import { colors, minTouch, radius, spacing } from './theme.ts'

afterEach(cleanup)

/** RN Web writes colours as rgba(); compare against the token's hex. */
function expectColor(actual: string, hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  expect([hex.toLowerCase(), `rgb(${r}, ${g}, ${b})`, `rgba(${r}, ${g}, ${b}, 1.00)`]).toContain(actual.toLowerCase())
}
const style = (node: Element) => getComputedStyle(node as HTMLElement)
const artImages = (root: ParentNode) => Array.from(root.querySelectorAll('img')).filter((img) => /btn_|sysbox|titlebar/.test(img.getAttribute('src') ?? ''))

describe('flat Button', () => {
  for (const variant of ['a', 'b'] as const) {
    it(`draws the same flat box in look ${variant}: no bevel art, token colours, card radius, 44 dp`, () => {
      const view = render(<Button label="Go" variant={variant} />)
      const button = screen.getByRole('button', { name: 'Go' })
      expect(artImages(view.container)).toHaveLength(0)
      expectColor(style(button).backgroundColor, colors.buttonFlat)
      expectColor(style(button).borderTopColor, colors.buttonFlatBorder)
      expect(style(button).borderTopLeftRadius).toBe(`${radius.card}px`)
      expect(style(button).minHeight).toBe(`${minTouch}px`)
    })
  }
  it('fills selected with chipSelected and white text, greys out disabled, tints danger', () => {
    render(<><Button label="Sel" selected /><Button label="Off" disabled /><Button label="Bad" danger /></>)
    const sel = screen.getByRole('button', { name: 'Sel' })
    expectColor(style(sel).backgroundColor, colors.chipSelected)
    expectColor(style(screen.getByText('Sel')).color, colors.white)
    expectColor(style(screen.getByRole('button', { name: 'Off' })).backgroundColor, colors.buttonDisabled)
    expectColor(style(screen.getByText('Off')).color, colors.buttonDisabledText)
    expectColor(style(screen.getByText('Bad')).color, colors.bad)
  })
})

describe('flat Popup', () => {
  it('is a flat sheet-radius panel with a title-kind heading and no RO window art', () => {
    const view = render(<PopupFrame title="Sure?" buttons={[{ label: 'No', onPress: () => {} }, { label: 'Yes', onPress: () => {} }]}><Text>Body</Text></PopupFrame>)
    expect(artImages(view.container)).toHaveLength(0)
    const panel = screen.getByTestId('popup-panel')
    expect(style(panel).borderTopLeftRadius).toBe(`${radius.sheet}px`)
    expectColor(style(panel).backgroundColor, colors.panel)
    expect(style(screen.getByText('Sure?')).fontSize).toBe('16px')
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })
  it('still renders a third button from older callers', () => {
    render(<PopupFrame title="Three" buttons={['A', 'B', 'C'].map((label) => ({ label, onPress: () => {} }))}><Text>x</Text></PopupFrame>)
    expect(screen.getAllByRole('button')).toHaveLength(3)
  })
  it('pads its scrolling body by spacing.md and draws no black focus outline', () => {
    render(<PopupFrame title="T"><Text>Body</Text></PopupFrame>)
    const body = screen.getByTestId('popup-body')
    expect(style(body).outlineStyle).toBe('none')
    expect(style(body.firstElementChild!).paddingTop).toBe(`${spacing.md}px`)
    expect(style(body.firstElementChild!).paddingLeft).toBe(`${spacing.md}px`)
  })
})

describe('scroll boxes', () => {
  it('Scroller has no outline by default and a focus-coloured ring on keyboard focus only', () => {
    render(<Scroller testID="sc"><Text>Line</Text></Scroller>)
    const box = screen.getByTestId('sc')
    expect(style(box).outlineStyle).toBe('none')
    const matches = vi.spyOn(Element.prototype, 'matches').mockImplementation(() => false)
    fireEvent.focus(box)
    expect(style(box).outlineStyle).toBe('none')
    fireEvent.blur(box)
    matches.mockImplementation((selector: string) => selector === ':focus-visible')
    fireEvent.focus(box)
    expect(style(box).outlineStyle).toBe('solid')
    expectColor(style(box).outlineColor, colors.focus)
    fireEvent.blur(box)
    expect(style(box).outlineStyle).toBe('none')
    matches.mockRestore()
  })
})

describe('flat TabBar', () => {
  const items = [
    { key: 'fight', label: 'Fight', icon: 'battle' },
    { key: 'character', label: 'Character', icon: 'status', badge: 3 }
  ]
  it('keeps the client menu icons, drops the button art, and badges an item', () => {
    const onSelect = vi.fn()
    const view = render(<TabBar items={items} activeKey="fight" onSelect={onSelect} variant="a" />)
    expect(artImages(view.container)).toHaveLength(0)
    expect(view.container.querySelector('img[src*="menu_bt_battle_press"]')).not.toBeNull()
    expect(view.container.querySelector('img[src*="menu_bt_status"]')).not.toBeNull()
    expectColor(style(screen.getByTestId('tab-bar')).backgroundColor, colors.panel)
    expect(screen.getByText('3')).toBeTruthy()
    const tab = screen.getByRole('tab', { name: 'Character, 3 new' })
    fireEvent.click(tab)
    expect(onSelect).toHaveBeenCalledWith('character')
    expect(screen.getByRole('tab', { name: 'Fight' }).getAttribute('aria-selected')).toBe('true')
  })
})

describe('kit gallery', () => {
  it('shows every new shared component once', () => {
    render(<FlatKitSection />)
    for (const id of ['kit-sheet-open', 'kit-tabs-underline', 'kit-tabs-segment', 'kit-chips', 'kit-badges',
      'kit-strip-info', 'kit-strip-warn', 'kit-strip-bad', 'kit-strip-good', 'kit-toast', 'kit-empty']) {
      expect(screen.getByTestId(id), id).toBeTruthy()
    }
    fireEvent.click(screen.getByTestId('kit-sheet-open'))
    expect(screen.getByTestId('kit-sheet-panel')).toBeTruthy()
  })
})
