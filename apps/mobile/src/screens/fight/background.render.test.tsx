// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: { background: (map: string) => (map === 'prt_fild08' ? { uri: 'https://assets.invalid/prt_fild08.jpg' } : null) }
}))

import { Background } from './Background.tsx'

afterEach(cleanup)

describe('fight backdrop (stage 6 Task 9)', () => {
  it('draws the map picture behind the scene, the scene size', () => {
    render(<Background map="prt_fild08" width={400} height={296} />)
    const image = screen.getByTestId('fight-background')
    expect(image).toBeTruthy()
    expect(image.outerHTML).toContain('prt_fild08.jpg')
  })

  it('draws nothing for a map without a picture, so the plain colour shows', () => {
    const { container } = render(<Background map="prontera" width={400} height={296} />)
    expect(screen.queryByTestId('fight-background')).toBeNull()
    expect(container.innerHTML).toBe('')
  })

  it('scrolls two tiles on the road, switches ground on arrival and stops for reduced animation', () => {
    const view = render(<Background map="prt_fild08" width={360} height={296} travelling />)
    expect(screen.getByTestId('fight-ground-scroll').innerHTML.match(/prt_fild08.jpg/g)?.length).toBeGreaterThanOrEqual(2)
    view.rerender(<Background map="unknown" width={360} height={296} travelling />)
    expect(screen.getByTestId('fight-ground-scroll').innerHTML).not.toContain('prt_fild08.jpg')
    view.rerender(<Background map="prt_fild08" width={360} height={296} />)
    expect(screen.queryByTestId('fight-ground-scroll')).toBeNull()
    expect(screen.getByTestId('fight-background')).toBeTruthy()
  })
})
