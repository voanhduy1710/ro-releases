import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createAssetIndex, type GeneratedAssets, type GeneratedSheet } from './asset-lookup.ts'

// Real art lists: the same manifest the copy script reads. Image ids are made up (Metro hands out the real ones).
const assetsOut = resolve(import.meta.dirname, '../../../../assets-out')
const manifest = JSON.parse(readFileSync(resolve(assetsOut, 'manifest.json'), 'utf8'))
const mapNamesPath = resolve(assetsOut, 'tables/map-names.json')

let nextId = 1
const sheet = (e: { json: string }): GeneratedSheet => ({
  image: nextId++,
  json: () => JSON.parse(readFileSync(resolve(assetsOut, e.json), 'utf8'))
})
const sheets = (table: Record<string, { json: string }>) =>
  Object.fromEntries(Object.entries(table).map(([key, e]) => [key, sheet(e)]))

const assets: GeneratedAssets = {
  monsters: sheets(manifest.monsters),
  bodies: sheets(manifest.players.bodies),
  heads: sheets(manifest.players.heads),
  items: Object.fromEntries(Object.keys(manifest.items).map((id) => [id, nextId++])),
  ui: Object.fromEntries(
    Object.entries<{ width: number; height: number }>(manifest.ui.pieces).map(([name, p]) => [name, { source: nextId++, width: p.width, height: p.height }])
  ),
  skillIcons: Object.fromEntries(Object.keys(manifest.ui.skillIcons).map((name) => [name, nextId++])),
  mapNames: existsSync(mapNamesPath) ? JSON.parse(readFileSync(mapNamesPath, 'utf8')) : {}
}
const index = createAssetIndex(assets)

describe('asset index', () => {
  it('finds a monster sheet and its idle action', () => {
    const anubis = index.monsterSheet('ANUBIS')
    expect(anubis?.json.sprites).toHaveLength(33)
    const idle = anubis?.json.actions.find((a) => a.group === 'idle')
    expect(idle?.frames).toHaveLength(7)
    expect(idle?.delayMs).toBe(62.5)
  })

  it('answers null for a monster with no art', () => {
    expect(index.monsterSheet('EMPELIUM')).toBeNull()
    expect(index.monsterSheet('constructor')).toBeNull()
  })

  it('reads a sheet JSON only once', () => {
    const poring = index.monsterSheet('PORING')
    expect(poring?.json).toBe(poring?.json)
  })

  it('finds an item icon', () => {
    expect(index.itemIcon(501)).not.toBeNull()
    expect(index.itemIcon(-1)).toBeNull()
  })

  it('finds a body and the anchor of its first idle frame', () => {
    const body = index.bodySheet('Swordman', 'Male')
    expect(body).not.toBeNull()
    const idle = body?.json.actions.find((a) => a.group === 'idle')
    expect(idle?.frames[0]?.anchors?.[0]).toEqual([1, -56])
  })

  it('finds heads for styles 1 to 31 and no others', () => {
    expect(index.headSheet(31, 'Female')).not.toBeNull()
    expect(index.headSheet(32, 'Female')).toBeNull()
  })

  it('falls back to the internal map name', () => {
    expect(index.mapDisplayName('no_such_map')).toBe('no_such_map')
  })

  // The names come from `pnpm assets:extract tables`, which has not been run (or does not exist) yet.
  it.skipIf(!existsSync(mapNamesPath))('shows a display name for a map', () => {
    expect(index.mapDisplayName('prt_fild08')).not.toBe('prt_fild08')
  })

  it('finds UI pieces with their size and skill icons by AegisName, and answers null for others', () => {
    expect(index.uiPiece('sysbox_lu')).toMatchObject({ width: 14, height: 14 })
    expect(index.uiPiece('btn_out_mid')).toMatchObject({ width: 6, height: 20 })
    expect(index.uiPiece('nothing')).toBeNull()
    expect(index.skillIcon('NV_BASIC')).not.toBeNull()
    expect(index.skillIcon('constructor')).toBeNull()
  })
})
