import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mobile = createRequire(new URL('../../../apps/mobile/package.json', import.meta.url))
const expo = createRequire(mobile.resolve('expo/package.json'))
const metroConfig = createRequire(expo.resolve('@expo/metro-config'))
const assets = metroConfig('metro/private/Assets')
const folders: string[] = []
const temp = () => { const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ro-metro-assets-')); folders.push(folder); return folder }
afterEach(() => { vi.restoreAllMocks(); for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true }) })

describe('pinned Metro asset-map optimization', () => {
  it('coalesces concurrent listings of the same directory, with unchanged asset paths and ordering', async () => {
    const dir = temp()
    const files = Array.from({ length: 200 }, (_, index) => path.join(dir, `icon_${index}.png`))
    for (const file of files) fs.writeFileSync(file, '')
    const listing = vi.spyOn(fs.promises, 'readdir')
    const result = await Promise.all(files.map(file => assets.getAssetFiles(file, 'android')))
    expect(result).toEqual(files.map(file => [file]))
    expect(listing).toHaveBeenCalledTimes(1)
    listing.mockClear()
    await assets.getAssetFiles(files[0], 'android')
    expect(listing).toHaveBeenCalledTimes(1) // A later request checks a fresh directory listing.
  })
  it('preserves platform/resolution selection and notices added, removed and renamed siblings', async () => {
    const dir = temp()
    const file = (name: string) => path.join(dir, name)
    for (const name of ['a.png', 'a@2x.png', 'a.android.png', 'a@3x.android.png']) fs.writeFileSync(file(name), '')
    expect(await assets.getAssetFiles(file('a.png'), 'android')).toEqual([file('a.android.png'), file('a@3x.android.png')])
    expect(await assets.getAssetFiles(file('a.png'), 'ios')).toEqual([file('a.png'), file('a@2x.png')])
    fs.rmSync(file('a@3x.android.png'))
    expect(await assets.getAssetFiles(file('a.png'), 'android')).toEqual([file('a.android.png')])
    fs.renameSync(file('a@2x.png'), file('a@4x.png'))
    expect(await assets.getAssetFiles(file('a.png'), 'ios')).toEqual([file('a.png'), file('a@4x.png')])
  })
  it('rehashes edited bytes and isolates mutable plugin/caller arrays from the cached map', async () => {
    const dir = temp(), file = path.join(dir, 'payload.bin')
    fs.writeFileSync(file, 'one')
    const first = await assets.getAssetData(file, 'payload.bin', [], 'android', '/assets')
    first.files.splice(0)
    first.scales.push(99)
    fs.writeFileSync(file, 'two')
    const next = await assets.getAssetData(file, 'payload.bin', [], 'android', '/assets')
    expect(next.hash).not.toBe(first.hash)
    expect(next.files).toEqual([file])
    expect(next.scales).toEqual([1])
  })
})
