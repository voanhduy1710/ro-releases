import { PNG } from 'pngjs'
import { expect, it } from 'vitest'
import { buildSheet } from './sheet.ts'
import type { ActData, ActLayer, SprFrames } from './types.ts'

it('packs original indexes alongside indexed pixels while leaving true-color frames unmasked', () => {
  const palette = Buffer.alloc(1024)
  palette.set([10, 20, 30, 0], 4)
  palette.set([10, 20, 30, 0], 8) // Same RGB, different palette slot: RGB matching would lose this distinction.
  const spr: SprFrames = {
    version: 0x201, indexedCount: 1, rgbaCount: 1, palette,
    frames: [
      { width: 3, height: 1, indices: Buffer.from([0, 1, 2]), rgba: Buffer.from([0,0,0,0,10,20,30,255,10,20,30,255]) },
      { width: 1, height: 1, rgba: Buffer.from([10,20,30,128]) }
    ]
  }
  const layer = (trueColour: boolean): ActLayer => ({ x: 0, y: 0, sprite: 0, trueColour, mirror: false, color: [255,255,255,255], scaleX: 1, scaleY: 1, rotation: 0 })
  const act: ActData = { version: 0x205, events: [], actions: [{ delayMs: 100, frames: [{ layers: [layer(false), layer(true)], event: -1, anchors: [] }] }] }
  const sheet = buildSheet('test', 'body', spr, act, [0])
  expect(sheet.indexPng).toBeDefined()
  expect(sheet.json.indexed).toEqual({ image: 'test.indices.png', palette: expect.stringMatching(/^palettes\/base-[a-f0-9]{64}\.pal$/) })
  expect(sheet.basePalette).toEqual(palette)
  expect(buildSheet('another','head',spr,act,[0]).json.indexed?.palette).toBe(sheet.json.indexed?.palette)
  const mask = PNG.sync.read(sheet.indexPng!)
  expect([mask.width, mask.height]).toEqual([sheet.json.width, sheet.json.height])
  const [x,y] = sheet.json.sprites[0]!
  const offset = (y*mask.width+x)*4
  expect([...mask.data.subarray(offset, offset+12)]).toEqual([0,0,0,255,1,0,0,255,2,0,0,255])
  const [tx,ty] = sheet.json.sprites[1]!
  expect(mask.data[(ty*mask.width+tx)*4+3]).toBe(0)
  const rgba = PNG.sync.read(sheet.png)
  expect([...rgba.data.subarray((ty*rgba.width+tx)*4,(ty*rgba.width+tx)*4+4)]).toEqual([10,20,30,128])
  expect(buildSheet('monster', 'monster', spr, act, [0]).indexPng).toBeUndefined()
})
