import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { afterEach, expect, it } from 'vitest'
import { extractMinimaps, MINIMAP_FOLDER } from './minimaps.ts'

const folders: string[] = []
afterEach(() => { for (const path of folders.splice(0)) rmSync(path, { recursive: true, force: true }) })
const folder = () => { const out = mkdtempSync(join(tmpdir(), 'minimap-')); folders.push(out); return out }

it('extracts Korean GRF map bitmaps, ignores other folders and reports corrupt art', () => {
  const bmp = Buffer.alloc(58)
  bmp.write('BM'); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14)
  bmp.writeInt32LE(1, 18); bmp.writeInt32LE(1, 22); bmp.writeUInt16LE(24, 28)
  bmp[54] = 10; bmp[55] = 20; bmp[56] = 30
  const out = folder()
  const result = extractMinimaps({ list: () => [MINIMAP_FOLDER + 'prt_fild08.bmp', MINIMAP_FOLDER + 'broken.bmp', MINIMAP_FOLDER + '..\\escape.bmp', MINIMAP_FOLDER + 'nested\\map.bmp', 'data\\texture\\other.bmp'], read: (name) => name.endsWith('broken.bmp') ? Buffer.alloc(0) : bmp }, out)
  expect(result.report).toMatchObject({ wanted: 2, found: 1, gaps: [{ name: 'broken' }] })
  const image = PNG.sync.read(readFileSync(join(out, 'minimaps/prt_fild08.png')))
  expect([...image.data]).toEqual([30, 20, 10, 255])
})

it('accepts a client with no minimaps and advertises the drawn fallback', () => {
  const result = extractMinimaps({ list: () => [], read: () => { throw new Error('unexpected read') } }, folder())
  expect(result.manifest).toEqual({})
  expect(result.report.warnings[0]).toContain('map box')
})
