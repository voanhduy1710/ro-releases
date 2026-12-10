// @vitest-environment happy-dom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Popup } from './Popup.tsx'
import { Button } from './Button.tsx'
import { Text } from './Text.tsx'

vi.mock('../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))
afterEach(cleanup)

// RN Web gives every modal the same z-index. Body portal order determines which
// one is painted on top; testing a frame's own z-index would miss this bug.
function portalOf(text: string): Element {
  let node: Element = screen.getByText(text)
  while (node.parentElement !== document.body) node = node.parentElement!
  return node
}

// RN Web gives only the active (topmost) modal the dialog role; each popup panel is also a named dialog.
function activeModal(): Element {
  const modals = screen.getAllByRole('dialog').filter((node) => node.getAttribute('data-testid') !== 'popup-panel')
  expect(modals).toHaveLength(1)
  return modals[0]!
}

function Picker({ nested = false }: { nested?: boolean }) {
  const [confirm, setConfirm] = useState(false)
  const [open, setOpen] = useState(false)
  const warning = <Popup visible={confirm} title="Lose the fight?" onRequestClose={() => setConfirm(false)} buttons={[{ label: 'Cancel', onPress: () => setConfirm(false) }]}><Text>Fight warning</Text></Popup>
  return <>
    <Button label="Open picker" onPress={() => setOpen(true)} />
    {!nested && warning}
    <Popup visible={open} title="Map details" onRequestClose={() => setOpen(false)} buttons={[{ label: 'Close', onPress: () => setOpen(false) }]}>
      <Button label="Go here" onPress={() => setConfirm(true)} />
      {nested && warning}
    </Popup>
  </>
}

describe('popup portal stacking', () => {
  for (const nested of [false, true]) {
    it(`opens a ${nested ? 'child' : 'previously mounted sibling'} confirmation above the picker, including on reopen`, () => {
      render(<Picker nested={nested} />)
      fireEvent.click(screen.getByRole('button', { name: 'Open picker' }))
      const picker = portalOf('Map details')
      expect(activeModal().textContent).toContain('Map details')
      for (let attempt = 0; attempt < 2; attempt++) {
        fireEvent.click(screen.getByRole('button', { name: 'Go here' }))
        const warning = portalOf('Lose the fight?')
        expect(picker.compareDocumentPosition(warning) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(warning).toBe(document.body.lastElementChild)
        expect(activeModal().textContent).toContain('Lose the fight?')
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(screen.queryByText('Lose the fight?')).toBeNull()
        expect(portalOf('Map details')).toBe(picker)
      }
      fireEvent.click(screen.getByRole('button', { name: 'Go here' }))
      fireEvent.keyUp(document, { key: 'Escape' })
      expect(screen.queryByText('Lose the fight?')).toBeNull()
      expect(activeModal().textContent).toContain('Map details')
      fireEvent.click(screen.getByRole('button', { name: 'Close' }))
      expect(screen.queryByText('Map details')).toBeNull()
    })
  }
})
