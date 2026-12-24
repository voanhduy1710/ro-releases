// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// F7: on web a still sprite must not open a WebGL context of its own (one Skia canvas each). It is drawn once into a
// CPU raster surface, encoded to a PNG data URI, cached, and shown with an RN Image.
const skia = vi.hoisted(() => {
  const state = {
    made: [] as { width: number; height: number }[],
    disposed: [] as string[],
    drawn: 0,
    /** Sheet image ids that are not loaded yet; `failed` ones failed. */
    pending: new Set<number>(),
    failed: new Set<number>(),
    uri: 'AAAA',
    useClock: null as unknown as ReturnType<typeof import('vitest').vi.fn>
  }
  return state
})
vi.mock('@shopify/react-native-skia', async () => {
  const { vi } = await import('vitest')
  skia.useClock = vi.fn(() => ({ value: 0 }))
  const paint = () => ({ setColor: () => {}, setStyle: () => {}, setStrokeWidth: () => {}, setAlphaf: () => {}, setColorFilter: () => {} })
  const canvas = () => ({
    save: () => {}, restore: () => {}, translate: () => {}, scale: () => {}, rotate: () => {}, clear: () => {},
    drawImageRectOptions: () => { skia.drawn++ }
  })
  return {
    BlendMode: {}, FilterMode: { Nearest: 0 }, MipmapMode: { None: 0 }, PaintStyle: {}, ImageFormat: { PNG: 4 },
    Canvas: ({ children }: { children?: unknown }) => <canvas data-testid="skia-canvas">{children as never}</canvas>,
    Picture: () => null,
    Skia: {
      Paint: paint, Color: () => 0, ColorFilter: { MakeBlend: () => ({}) },
      Surface: {
        Make: (width: number, height: number) => {
          skia.made.push({ width, height })
          return {
            getCanvas: canvas,
            flush: () => {},
            makeImageSnapshot: () => ({ encodeToBase64: () => skia.uri, dispose: () => skia.disposed.push('image') }),
            dispose: () => skia.disposed.push('surface')
          }
        }
      }
    },
    createPicture: (draw: (c: unknown) => void) => { draw(canvas()); return {} }
  }
})
vi.mock('react-native-reanimated', () => ({ useDerivedValue: () => ({ value: {} }) }))
vi.mock('./use-sprite-clock.ts', () => ({ useSpriteClock: () => skia.useClock() }))
vi.mock('./use-srgb-buffer.ts', () => ({ useSrgbBuffer: () => null }))
vi.mock('./sprite-cache.ts', () => ({
  spriteCache: {
    state: (ref: { image: number }) => (skia.failed.has(ref.image) ? 'failed' : skia.pending.has(ref.image) ? 'loading' : 'ready'),
    get: (ref: { image: number }) => (skia.pending.has(ref.image) || skia.failed.has(ref.image) ? null : { id: ref.image })
  },
  useSheetImages: () => skia.pending.size * 10 + skia.failed.size
}))
vi.mock('./draw-list.ts', () => ({
  planSprite: () => ({
    kind: 'sprite',
    compiled: { frames: [[{ from: 'head', tint: [1, 1, 1, 1], src: { x: 0, y: 0, width: 4, height: 4 }, dst: { x: -2, y: -8, width: 4, height: 4 }, x: 0, y: 0, rotationDeg: 0, scaleX: 1, scaleY: 1 }, { from: 'body', tint: [1, 1, 1, 1], src: { x: 0, y: 0, width: 4, height: 4 }, dst: { x: -2, y: -4, width: 4, height: 4 }, x: 0, y: 0, rotationDeg: 0, scaleX: 1, scaleY: 1 }]], delayMs: 100, mode: 'loop' }
  })
}))

import { SpriteCanvas, clearStillSpriteImages, type SpriteSpec } from './SpriteCanvas.tsx'

const sheet = { image: 7, json: {} } as unknown as NonNullable<SpriteSpec['sheet']>
const sprite = (extra: Partial<SpriteSpec> = {}): SpriteSpec => ({ key: 'a', sheet, label: 'Poring', group: 'idle', facing: 0, x: 20, y: 40, startedAtMs: 0, ...extra })

beforeEach(() => {
  clearStillSpriteImages()
  skia.made.length = 0
  skia.disposed.length = 0
  skia.drawn = 0
  skia.pending.clear()
  skia.failed.clear()
  skia.uri = 'AAAA'
})
afterEach(cleanup)

it('draws a still sprite into an image (a PNG data URI), with no Skia canvas', () => {
  const { container } = render(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0 })]} />)
  expect(container.querySelector('[data-testid="skia-canvas"]')).toBeNull()
  expect(container.innerHTML).toContain('data:image/png;base64,AAAA')
  // Native scale: the raster is the box times the device pixel ratio, as Skia's web canvas sizes its own.
  expect(skia.made).toEqual([{ width: 40 * window.devicePixelRatio, height: 56 * window.devicePixelRatio }])
  expect(skia.drawn).toBe(1)
})

it('draws the same still picture once: a second mount reuses the cached image', () => {
  render(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0 })]} />)
  cleanup()
  const { container } = render(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0 })]} />)
  expect(container.innerHTML).toContain('data:image/png;base64,AAAA')
  expect(skia.made).toHaveLength(1)
  expect(skia.drawn).toBe(1)
})

it('another frame is another picture', () => {
  render(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0 })]} />)
  render(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 1 })]} />)
  expect(skia.made).toHaveLength(2)
})

it('holds no Skia object: the surface and its snapshot are released right after encoding', () => {
  render(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0 })]} />)
  expect(skia.disposed.sort()).toEqual(['image', 'surface'])
})

it('the animated path (Fight) is still a live Skia canvas on the clock', () => {
  const { container } = render(<SpriteCanvas width={40} height={56} sprites={[sprite()]} />)
  expect(container.querySelector('[data-testid="skia-canvas"]')).not.toBeNull()
  expect(skia.useClock).toHaveBeenCalled()
  expect(skia.made).toHaveLength(0)
})

const head = { image: 8, json: {} } as unknown as NonNullable<SpriteSpec['sheet']>

it('waits for the head sheet: the body alone is not drawn or cached, and the picture drawn once the head is in has it', () => {
  skia.pending.add(8)
  const { container, rerender } = render(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0, head })]} />)
  expect(skia.made).toHaveLength(0)
  expect(container.innerHTML).not.toContain('data:image/png')
  skia.pending.delete(8)
  skia.uri = 'HEAD'
  rerender(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0, head })]} />)
  expect(skia.made).toHaveLength(1)
  expect(skia.drawn).toBe(2)
  expect(container.innerHTML).toContain('data:image/png;base64,HEAD')
})

it('a picture drawn with a failed head is not reused once the head loads', () => {
  skia.failed.add(8)
  const { container, rerender } = render(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0, head })]} />)
  expect(skia.drawn).toBe(1)
  skia.failed.delete(8)
  skia.uri = 'HEAD'
  rerender(<SpriteCanvas width={40} height={56} sprites={[sprite({ frame: 0, head })]} />)
  expect(skia.drawn).toBe(3)
  expect(container.innerHTML).toContain('data:image/png;base64,HEAD')
})
