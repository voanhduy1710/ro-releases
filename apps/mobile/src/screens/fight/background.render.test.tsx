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
})
