import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { afterAll, describe, expect, it } from 'vitest'
import { clientAvailable } from './paths.ts'
import { run } from './run.ts'
import type { SheetJson } from './sprite/sheet.ts'

describe('run', () => {
  it('explains the command line and fails on a command it does not know', () => {
    const lines: string[] = []
    expect(run(['everything'], (line) => lines.push(line))).toBe(2)
    expect(run(['players', '--names', 'a'], (line) => lines.push(line))).toBe(2)
    expect(lines[0]).toMatch(/^Usage:/)
  })
})

describe.skipIf(!clientAvailable)('run monsters --names ANUBIS,PORING,NO_SUCH_MOB', () => {
  const out = mkdtempSync(join(tmpdir(), 'asset-extract-'))
  afterAll(() => rmSync(out, { recursive: true, force: true }))
  const readJson = (file: string): any => JSON.parse(readFileSync(join(out, file), 'utf8'))
  let exitCode = -1

  it('exits with 0 although one name is unknown', () => {
    exitCode = run(['monsters', '--names', 'ANUBIS,PORING,NO_SUCH_MOB', '--out', out], () => {})
    expect(exitCode).toBe(0)
  })

  it.each(['ANUBIS', 'PORING'])('writes %s as a sheet whose JSON stays inside the PNG', (name) => {
    expect(exitCode).toBe(0)
    const json = readJson(`monsters/${name}.json`) as SheetJson
    const png = PNG.sync.read(readFileSync(join(out, 'monsters', json.image)))
    expect([png.width, png.height]).toEqual([json.width, json.height])
    expect(json.sprites.length).toBeGreaterThan(0)
    for (const [x, y, width, height] of json.sprites) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(x + width).toBeLessThanOrEqual(png.width)
      expect(y + height).toBeLessThanOrEqual(png.height)
    }

    // The fight screen's actions are there, facing the party, and every layer points at a rectangle.
    for (const group of ['idle', 'attack', 'hurt', 'die']) {
      const action = json.actions.find((entry) => entry.group === group && entry.directions.includes(0))
      expect(action?.frames.length).toBeGreaterThan(0)
      expect(action?.delayMs).toBeGreaterThan(0)
    }
    for (const action of json.actions) {
      for (const frame of action.frames) {
        for (const layer of frame.layers) expect(json.sprites[layer[0]]).toBeDefined()
        if (frame.sound !== undefined) expect(json.sounds[frame.sound]).toBeDefined()
      }
    }
  })

  it('lists both in the manifest and the unknown name in the gap report', () => {
    expect(exitCode).toBe(0)
    const manifest = readJson('manifest.json')
    expect(Object.keys(manifest.monsters)).toEqual(['ANUBIS', 'PORING'])
    expect(existsSync(join(out, manifest.monsters.ANUBIS.image))).toBe(true)

    const report = readJson('gap-report.json').monsters
    expect(report.wanted).toBe(3)
    expect(report.found).toBe(2)
    expect(report.coverage).toBe('66.7%')
    expect(report.gaps).toEqual([{ name: 'NO_SUCH_MOB', reason: expect.stringMatching(/not in the client/) }])
  })

  it('adds item icons without dropping the monsters from the manifest', () => {
    expect(run(['items', '--names', '501,No_Such_Item', '--out', out], () => {})).toBe(0)
    const icon = PNG.sync.read(readFileSync(join(out, 'items/501.png')))
    expect([icon.width, icon.height]).toEqual([24, 24])
    // The icon's background (magenta in the client) is transparent, the potion is not.
    expect(icon.data[3]).toBe(0)
    expect(icon.data.some((value, index) => index % 4 === 3 && value === 255)).toBe(true)

    const manifest = readJson('manifest.json')
    expect(Object.keys(manifest.items)).toEqual(['501'])
    expect(Object.keys(manifest.monsters)).toEqual(['ANUBIS', 'PORING'])
    expect(readJson('gap-report.json').items.gaps).toHaveLength(1)
  })
})
