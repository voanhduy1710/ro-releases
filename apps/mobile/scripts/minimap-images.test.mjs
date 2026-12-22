import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { copyMinimaps, minimapsToShip, shrinkMinimap } from './minimap-images.mjs'

const { PNG } = createRequire(new URL('../../../tools/asset-extract/package.json', import.meta.url))('pngjs')
const root = path.resolve(import.meta.dirname, '../../..')
const dirs = []
const scratch = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'minimap-images-'))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** A PNG whose pixels come from `at(x, y)` as [r, g, b, a]. */
function picture(width, height, at) {
  const png = new PNG({ width, height })
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) png.data.set(at(x, y), (y * width + x) * 4)
  return PNG.sync.write(png)
}
const pixel = (png, x, y) => [...png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 4)]
const busy = (x, y) => [(x * 7 + y * 3) % 256, (x * x + y) % 256, (x + y * y) % 256, 255]

describe('shrinkMinimap', () => {
  it('fits the longer side to 256 px and keeps the shape', () => {
    const square = PNG.sync.read(shrinkMinimap(picture(512, 512, busy)))
    expect([square.width, square.height]).toEqual([256, 256])
    const tall = PNG.sync.read(shrinkMinimap(picture(427, 512, busy)))
    expect([tall.width, tall.height]).toEqual([214, 256])
    const strip = PNG.sync.read(shrinkMinimap(picture(1200, 1, busy)))
    expect([strip.width, strip.height]).toEqual([256, 1])
  })

  it('never enlarges a small map, and keeps its pixels', () => {
    const source = picture(12, 12, (x, y) => [x * 20, y * 20, 0, 255])
    const out = PNG.sync.read(shrinkMinimap(source))
    expect([out.width, out.height]).toEqual([12, 12])
    expect(out.data.equals(PNG.sync.read(source).data)).toBe(true)
  })

  it('keeps flat colours exact and see-through ground see-through, without a dark edge', () => {
    // Left half see-through (stored as black, as the extractor does), right half white, with the edge inside a pixel.
    const out = PNG.sync.read(shrinkMinimap(picture(512, 512, (x) => (x < 255 ? [0, 0, 0, 0] : [255, 255, 255, 255]))))
    expect(pixel(out, 0, 0)[3]).toBe(0)
    expect(pixel(out, 200, 100)).toEqual([255, 255, 255, 255])
    const edge = pixel(out, 127, 100)
    expect(edge.slice(0, 3)).toEqual([255, 255, 255])
    expect(edge[3]).toBeGreaterThan(100)
    expect(edge[3]).toBeLessThan(155)
  })

  it('uses at most 256 colours, stays close to the full-colour picture and is much smaller', () => {
    const source = picture(512, 512, (x, y) => [x >> 1, y >> 1, (x + y) >> 2, 255])
    const bytes = shrinkMinimap(source)
    const out = PNG.sync.read(bytes)
    const seen = new Set()
    let worst = 0
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const [r, g, b] = pixel(out, x, y)
      seen.add((r << 16) | (g << 8) | b)
      worst = Math.max(worst, Math.abs(r - x), Math.abs(g - y), Math.abs(b - ((x + y) >> 1)))
    }
    expect(seen.size).toBeLessThanOrEqual(256)
    expect(worst).toBeLessThan(24)
    expect(bytes.length).toBeLessThan(source.length / 2)
  })
})

describe('minimapsToShip', () => {
  const sourceDir = () => {
    const dir = scratch()
    mkdirSync(path.join(dir, 'minimaps'))
    writeFileSync(path.join(dir, 'minimaps/town.png'), 'x')
    writeFileSync(path.join(dir, 'minimaps/old.png'), 'x')
    return dir
  }
  it('keeps maps of the game that have a picture and leaves out the rest', () => {
    const minimaps = { town: { file: 'minimaps/town.png' }, old: { file: 'minimaps/old.png' }, lost: { file: 'minimaps/lost.png' } }
    expect(minimapsToShip(minimaps, ['town', 'lost', 'no_picture'], sourceDir())).toEqual([['town', 'minimaps/town.png']])
  })
  it('accepts art with no minimaps', () => {
    expect(minimapsToShip(undefined, ['town'], sourceDir())).toEqual([])
  })

  // The real art is not in git, so this part runs only on a PC that has extracted it.
  const manifestFile = path.join(root, 'assets-out/manifest.json')
  const mapsFile = path.join(root, 'packages/game-data/data/maps.json')
  it.skipIf(!existsSync(manifestFile) || !existsSync(mapsFile))('every map of the game that has a minimap file still gets one', () => {
    const { minimaps = {} } = JSON.parse(readFileSync(manifestFile, 'utf8'))
    const names = JSON.parse(readFileSync(mapsFile, 'utf8')).map((map) => map.name)
    const shipped = new Map(minimapsToShip(minimaps, names, path.join(root, 'assets-out')))
    const withFile = names.filter((name) => existsSync(path.join(root, 'assets-out/minimaps', `${name}.png`)))
    expect(withFile.filter((name) => !shipped.has(name))).toEqual([])
    expect([...shipped.keys()].filter((name) => !names.includes(name))).toEqual([])
  })
})

describe('copyMinimaps', () => {
  const setup = () => {
    const dir = scratch()
    const from = path.join(dir, 'from')
    const to = path.join(dir, 'to')
    mkdirSync(path.join(from, 'minimaps'), { recursive: true })
    for (const name of ['a', 'b']) writeFileSync(path.join(from, `minimaps/${name}.png`), picture(300, 300, busy))
    return { from, to, files: ['minimaps/a.png', 'minimaps/b.png'], record: path.join(to, 'minimaps.json') }
  }

  it('leaves the originals untouched and writes small copies', () => {
    const { from, to, files, record } = setup()
    const before = files.map((file) => readFileSync(path.join(from, file)))
    expect(copyMinimaps(files, from, to, record)).toBe(2)
    files.forEach((file, i) => {
      expect(readFileSync(path.join(from, file)).equals(before[i])).toBe(true)
      expect(PNG.sync.read(readFileSync(path.join(to, file))).width).toBe(256)
    })
  })

  it('does not redo unchanged files, and redoes a changed, damaged or missing one', () => {
    const { from, to, files, record } = setup()
    copyMinimaps(files, from, to, record)
    const time = statSync(path.join(to, files[0])).mtimeMs
    expect(copyMinimaps(files, from, to, record)).toBe(0)
    expect(statSync(path.join(to, files[0])).mtimeMs).toBe(time)

    writeFileSync(path.join(from, files[0]), picture(300, 300, () => [9, 9, 9, 255]))
    expect(copyMinimaps(files, from, to, record)).toBe(1)
    expect(pixel(PNG.sync.read(readFileSync(path.join(to, files[0]))), 5, 5)).toEqual([9, 9, 9, 255])

    writeFileSync(path.join(to, files[0]), '')
    rmSync(path.join(to, files[1]))
    expect(copyMinimaps(files, from, to, record)).toBe(2)
    expect(PNG.sync.read(readFileSync(path.join(to, files[0]))).width).toBe(256)

    writeFileSync(record, 'half a rec')
    expect(copyMinimaps(files, from, to, record)).toBe(2)
  })
})
