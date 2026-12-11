// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

// The web crash "Cannot pass deleted object as a pointer of type sk_sp<Image>" (phase 68 browser check): a canvas
// read a sheet image during render, and a load that finished before the canvas's effects ran freed that image, so
// the canvas's first draw used a deleted image. Images here are fakes with a `deleted` flag, like CanvasKit's.
interface FakeImage { uri: string; deleted: boolean; dispose(): void }
const loads = vi.hoisted(() => new Map<string, (image: unknown) => void>())
vi.mock('@shopify/react-native-skia', () => ({
  AlphaType: {}, ColorType: {},
  Skia: { Image: { MakeImageFromEncoded: (uri: string) => ({ uri, deleted: false, dispose() { this.deleted = true }, makeNonTextureImage: () => null }) } },
  loadData: (uri: string, decode: (data: string) => unknown) => new Promise((resolve) => loads.set(uri, () => resolve(decode(uri))))
}))
vi.mock('./asset-uri.ts', () => ({ assetUri: (image: string) => image }))
vi.mock('../data/asset-lookup.ts', () => ({ dyePixels: () => new Uint8Array() }))

import { SPRITE_CACHE_MAX, spriteCache, useSheetImages } from './sprite-cache.ts'
import type { SheetRef } from '../data/asset-lookup.ts'

const ref = (name: string) => ({ image: name, json: {} }) as unknown as SheetRef

/** Waits, letting microtasks and the scheduler's tasks (React's commits and passive effects) run, until `done`. */
async function until(done: () => boolean): Promise<void> {
  for (let tries = 0; tries < 200 && !done(); tries++) await new Promise((resolve) => setTimeout(resolve, 10))
  expect(done()).toBe(true)
}

function Holder({ names }: { names: readonly string[] }) {
  useSheetImages(names.map(ref))
  return null
}

afterEach(cleanup)

it('a sheet read during render is not freed by a load that finishes before the effects run', async () => {
  const held = Array.from({ length: SPRITE_CACHE_MAX }, (_, at) => `held-${at}`)
  const drawn: { image: FakeImage | null; deletedAtDraw: boolean | null } = { image: null, deletedAtDraw: null }
  // A canvas that starts drawing a loaded sheet, like AnimatedSpriteCanvas: it reads the image in render and its
  // drawing worklet first runs after the effects. Another load finishes in between (after the commit).
  function Canvas() {
    useSheetImages([ref('monster')])
    const image = spriteCache.get(ref('monster')) as FakeImage | null
    useLayoutEffect(() => loads.get('late')?.(null), [])
    useEffect(() => {
      if (image === null || drawn.image !== null) return
      drawn.image = image
      drawn.deletedAtDraw = image.deleted
    }, [image])
    return null
  }
  let showCanvas: (show: boolean) => void = () => {}
  function Screen() {
    const [show, setShow] = useState(false)
    showCanvas = setShow
    return <><Holder names={held} />{show ? <Canvas /> : null}</>
  }
  render(<Screen />)

  // A full cache of sheets that the screen draws, plus one loaded sheet nobody draws any more, and one still loading.
  spriteCache.get(ref('monster'))
  for (const name of [...held, 'monster']) loads.get(name)?.(null)
  await until(() => spriteCache.loadedCount() === SPRITE_CACHE_MAX + 1)
  spriteCache.get(ref('late'))

  // Outside `act`, as in the app: React commits, then runs the passive effects in a later task.
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false
  showCanvas(true)
  await until(() => drawn.image !== null)

  expect(spriteCache.state(ref('late'))).toBe('ready')
  expect(drawn.image?.uri).toBe('monster')
  expect(drawn.deletedAtDraw).toBe(false)
})
