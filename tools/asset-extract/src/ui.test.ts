import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { afterAll, describe, expect, it } from 'vitest'
import { clientAvailable, skipMessage } from './paths.ts'
import { run } from './run.ts'
import { uiWanted } from './ui-list.ts'

describe('the list of UI pieces', () => {
  it('has no name twice', () => {
    const names = uiWanted.map((piece) => piece.name)
    expect(new Set(names).size).toBe(names.length)
  })
})

if (!clientAvailable) console.log(skipMessage)

describe.skipIf(!clientAvailable)('run ui', () => {
  const out = mkdtempSync(join(tmpdir(), 'asset-extract-ui-'))
  afterAll(() => rmSync(out, { recursive: true, force: true }))
  const readJson = (file: string): any => JSON.parse(readFileSync(join(out, file), 'utf8'))
  const readPng = (file: string): PNG => PNG.sync.read(readFileSync(join(out, file)))

  it('exits with 0 and writes the frame, title bar, button and gauge pieces', () => {
    expect(run(['ui', '--out', out], () => {})).toBe(0)
    for (const name of ['sysbox_lu', 'sysbox_bg', 'titlebar_mid', 'btn_out_mid', 'btn_press_mid', 'gzered_mid', 'equipwin_bg', 'skills/SM_BASH', 'menu_bt_battle']) {
      expect(existsSync(join(out, 'ui', `${name}.png`)), name).toBe(true)
    }
  })

  it('turns the client\'s magenta into transparency', () => {
    // The close button of the title bar is a round button on a magenta corner.
    const png = readPng('ui/sys_close_a.png')
    expect(png.data[3]).toBe(0)
    expect(png.data.some((value, index) => index % 4 === 3 && value === 255)).toBe(true)
    for (let at = 0; at < png.data.length; at += 4) {
      const magenta = png.data[at] === 255 && png.data[at + 1] === 0 && png.data[at + 2] === 255
      expect(magenta && png.data[at + 3] === 255).toBe(false)
    }
  })

  it('describes each piece in the manifest with its size and how it tiles', () => {
    const manifest = readJson('manifest.json').ui
    const corner = manifest.pieces.sysbox_lu
    expect(corner).toMatchObject({ file: 'ui/sysbox_lu.png', width: 14, height: 14, tile: 'corner' })
    expect(manifest.pieces.sysbox_mu.tile).toBe('stretch-x')
    expect(manifest.pieces.sysbox_bg.tile).toBe('fill')
    expect(manifest.skillIcons.SM_BASH).toMatchObject({ file: 'ui/skills/SM_BASH.png', width: 24, height: 24 })
    expect(manifest.notes.fonts).toMatch(/no font/)
    const png = readPng(corner.file)
    expect([png.width, png.height]).toEqual([14, 14])
  })

  it('reports missing pieces in the gap report instead of failing', () => {
    const report = readJson('gap-report.json').ui
    // The pieces of ui-list.ts plus a skill icon for every skill in a job tree.
    expect(report.wanted).toBeGreaterThanOrEqual(uiWanted.length)
    expect(report.found + report.gaps.length).toBe(report.wanted)
  })
})
