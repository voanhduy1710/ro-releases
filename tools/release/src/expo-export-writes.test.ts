import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Expo's web export used to start every file write at the same moment. Node on Windows can hold about 8,189 files
// open, so the export died with EMFILE once the game had more files than that (patches/@expo__cli@*.patch).
const mobile = createRequire(new URL('../../../apps/mobile/package.json', import.meta.url))
const expo = createRequire(mobile.resolve('expo/package.json'))
const cli = path.dirname(expo.resolve('@expo/cli/package.json'))
const { persistMetroFilesAsync } = createRequire(path.join(cli, 'package.json'))('./build/src/export/saveAssets.js')
const folders: string[] = []
const temp = () => { const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ro-expo-writes-')); folders.push(folder); return folder }
afterEach(() => { vi.restoreAllMocks(); for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true }) })

const entry = (contents: string) => ({ contents, targetDomain: 'client', assetId: 'art' })

describe('pinned Expo export writes', () => {
  it('writes in small groups however many files there are, and writes all of them', async () => {
    const files = new Map(Array.from({ length: 20_000 }, (_, i) => [`assets/art/${i}.png`, entry(String(i))]))
    const written = new Map<string, unknown>()
    let open = 0
    let most = 0
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(fs.promises, 'mkdir').mockResolvedValue(undefined)
    vi.spyOn(fs.promises, 'writeFile').mockImplementation(async (file, contents) => {
      most = Math.max(most, ++open)
      await new Promise((done) => setImmediate(done))
      open--
      written.set(path.basename(String(file)), contents)
    })
    await persistMetroFilesAsync(files, temp())
    expect(written.size).toBe(files.size)
    expect(written.get('19999.png')).toBe('19999')
    expect(most).toBeGreaterThan(1)
    expect(most).toBeLessThanOrEqual(64)
  })

  it('puts the real files in place with their contents', async () => {
    const dir = temp()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await persistMetroFilesAsync(new Map([['index.html', { contents: '<html>' }], ['a/b/c.bin', { contents: Buffer.from([1, 2, 3]) }]]), dir)
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toBe('<html>')
    expect([...fs.readFileSync(path.join(dir, 'a/b/c.bin'))]).toEqual([1, 2, 3])
  })

  it('fails when one write fails, and starts no further groups', async () => {
    const files = new Map(Array.from({ length: 5_000 }, (_, i) => [`${i}.png`, entry('x')]))
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(fs.promises, 'mkdir').mockResolvedValue(undefined)
    let started = 0
    vi.spyOn(fs.promises, 'writeFile').mockImplementation(async () => { if (++started === 10) throw new Error('disk full') })
    await expect(persistMetroFilesAsync(files, temp())).rejects.toThrow('disk full')
    await new Promise((done) => setTimeout(done, 20))
    expect(started).toBeLessThan(200)
  })
})
