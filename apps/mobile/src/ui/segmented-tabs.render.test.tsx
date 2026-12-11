// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SegmentedTabs } from './SegmentedTabs.tsx'
import { Tabs } from './Tabs.tsx'

vi.mock('../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))
afterEach(cleanup)

const items = ['Status', 'Equipment', 'Skills', 'Roster', 'Rules'].map((label) => ({ key: label.toLowerCase(), label }))

describe('SegmentedTabs', () => {
  it('renders 5 items in one non-wrapping row', () => {
    render(<SegmentedTabs items={items} activeKey="status" onSelect={() => {}} />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs).toHaveLength(5)
    for (let node: HTMLElement | null = tabs[0] ?? null; node && node !== document.body; node = node.parentElement) {
      expect(getComputedStyle(node).flexWrap).not.toBe('wrap')
    }
  })

  it('marks the active item selected and reports presses', () => {
    const onSelect = vi.fn()
    render(<SegmentedTabs items={items} activeKey="skills" onSelect={onSelect} />)
    expect(screen.getByRole('tab', { name: 'Skills' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: 'Status' }).getAttribute('aria-selected')).toBe('false')
    fireEvent.click(screen.getByRole('tab', { name: 'Rules' }))
    expect(onSelect).toHaveBeenCalledWith('rules')
  })

  it('shows badges only above zero and caps at 99+', () => {
    const withBadges = [
      { key: 'a', label: 'A', badge: 81 },
      { key: 'b', label: 'B', badge: 0 },
      { key: 'c', label: 'C', badge: null },
      { key: 'd', label: 'D', badge: 250 }
    ]
    render(<SegmentedTabs items={withBadges} activeKey="a" onSelect={() => {}} />)
    expect(screen.getByText('81')).toBeTruthy()
    expect(screen.getByText('99+')).toBeTruthy()
    expect(screen.queryByText('0')).toBeNull()
  })

  it('is a tablist whose tab names carry the badge', () => {
    for (const variant of ['underline', 'segment'] as const) {
      render(<SegmentedTabs variant={variant} items={[{ key: 's', label: 'Status', badge: 81 }, { key: 'e', label: 'Equipment', badge: 0 }]} activeKey="s" onSelect={() => {}} />)
      expect(screen.getByRole('tablist')).toBeTruthy()
      expect(screen.getByRole('tab', { name: 'Status, 81 new' })).toBeTruthy()
      expect(screen.getByRole('tab', { name: 'Equipment' })).toBeTruthy()
      cleanup()
    }
  })

  it('uses one font weight for every tab, so the row does not jitter when the active one changes', () => {
    render(<SegmentedTabs items={items} activeKey="skills" onSelect={() => {}} />)
    const weights = new Set(items.map((item) => getComputedStyle(screen.getByText(item.label)).fontWeight))
    expect(weights.size).toBe(1)
  })

  it('segment variant renders equal items and selects', () => {
    const onSelect = vi.fn()
    render(<SegmentedTabs variant="segment" items={items.slice(0, 2)} activeKey="status" onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Equipment' }))
    expect(onSelect).toHaveBeenCalledWith('equipment')
  })
})

describe('Tabs', () => {
  it('delegates to SegmentedTabs', () => {
    const onSelect = vi.fn()
    render(<Tabs tabs={items} activeKey="status" onSelect={onSelect} variant="a" />)
    expect(screen.getAllByRole('tab')).toHaveLength(5)
    fireEvent.click(screen.getByRole('tab', { name: 'Skills' }))
    expect(onSelect).toHaveBeenCalledWith('skills')
  })
})
