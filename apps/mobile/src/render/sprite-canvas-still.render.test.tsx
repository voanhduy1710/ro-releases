// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const skia = vi.hoisted(() => ({ useClock: vi.fn(() => ({ value: 0 })), createPicture: vi.fn(() => ({})), derived: vi.fn(() => ({ value: {} })) }))
vi.mock('@shopify/react-native-skia', () => {
  const paint = () => ({ setColor: () => {}, setStyle: () => {}, setStrokeWidth: () => {}, setAlphaf: () => {}, setColorFilter: () => {} })
  return {
    BlendMode: {}, FilterMode: {}, MipmapMode: {}, PaintStyle: {},
    Canvas: ({ children }: { children?: unknown }) => <>{children as never}</>,
    Picture: () => null,
    Skia: { Paint: paint, Color: () => 0, ColorFilter: { MakeBlend: () => ({}) } },
    createPicture: skia.createPicture
  }
})
vi.mock('react-native-reanimated', () => ({ useDerivedValue: skia.derived }))
vi.mock('./use-sprite-clock.ts', () => ({ useSpriteClock: skia.useClock }))
vi.mock('./use-srgb-buffer.ts', () => ({ useSrgbBuffer: () => null }))
vi.mock('./sprite-cache.ts', () => ({ spriteCache: { state: () => 'loaded', get: () => null }, useSheetImages: () => 0 }))

import { SpriteCanvas, type SpriteSpec } from './SpriteCanvas.tsx'

const sprite = (extra: Partial<SpriteSpec> = {}): SpriteSpec => ({ key: 'a', sheet: null, label: 'Poring', group: 'idle', facing: 0, x: 20, y: 40, startedAtMs: 0, ...extra })

beforeEach(() => { skia.useClock.mockClear(); skia.derived.mockClear() })
afterEach(cleanup)

it('draws still sprites (a fixed frame, nothing moving) without reading the clock', () => {
  render(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0 })]} />)
  expect(skia.useClock).not.toHaveBeenCalled()
  expect(skia.derived).not.toHaveBeenCalled()
})

it('still runs the clock for animated sprites', () => {
  render(<SpriteCanvas width={40} height={56} sprites={[sprite()]} />)
  expect(skia.useClock).toHaveBeenCalled()
  expect(skia.derived).toHaveBeenCalled()
})

it('a fixed frame with bars or a hit effect keeps the clock', () => {
  render(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0, bars: { hp: 1, maxHp: 2, top: 0, width: 20 } })]} />)
  expect(skia.useClock).toHaveBeenCalled()
})
