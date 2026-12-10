import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createAssetIndex, dyePixels, type GeneratedAssets, type GeneratedSheet } from './asset-lookup.ts'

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

  it('finds heads for the standard styles 1 to 31 and none for style 0 or 999', () => {
    // Styles past 31 come only from the optional Trinity.grf fallback (stage 6 Task 8), so they may or may not exist.
    for (let style = 1; style <= 31; style++) expect(index.headSheet(style, 'Female')).not.toBeNull()
    expect(index.headSheet(0, 'Female')).toBeNull()
    expect(index.headSheet(999, 'Female')).toBeNull()
  })

  it('falls back to the internal map name', () => {
    expect(index.mapDisplayName('no_such_map')).toBe('no_such_map')
  })

  it('shows a display name for a map', () => {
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

describe('dyes (stage 6 Task 8)', () => {
  const dyed = createAssetIndex({
    ...assets,
    bodyDyes: { Swordman_m: { indices: 9001, palette: 9002, colors: [1, 2, 4] } },
    headDyes: { '1_f': { indices: 9003, palette: 9004, colors: [1, 2, 3, 4, 5, 6, 7, 8] } }
  })

  it('hands out a dyed sheet only for a dye with art; any other colour draws the plain sheet (Review Focus 5)', () => {
    expect(dyed.bodySheet('Swordman', 'Male', 2)?.dye).toEqual({ indices: 9001, palette: 9002, row: 2 })
    expect(dyed.bodySheet('Swordman', 'Male', 3)?.dye).toBeUndefined()
    expect(dyed.bodySheet('Swordman', 'Male', 0)?.dye).toBeUndefined()
    expect(dyed.bodySheet('Swordman', 'Female', 2)?.dye).toBeUndefined()
    expect(dyed.bodySheet('Swordman', 'Male', 3)?.image).toBe(dyed.bodySheet('Swordman', 'Male')?.image)
    expect(dyed.headSheet(1, 'Female', 8)?.dye?.row).toBe(8)
    expect(dyed.headSheet(999, 'Female', 8)).toBeNull()
    expect(dyed.bodyColors('Swordman', 'Male')).toEqual([0, 1, 2, 4])
    expect(dyed.hairColors(2, 'Male')).toEqual([0])
    expect(index.bodySheet('Swordman', 'Male', 2)?.dye).toBeUndefined()
  })

  it('a dyed pixel differs from the base only in the colours of its palette slot', () => {
    // Three pixels: slot 5, a true-colour pixel (mask alpha 0) and transparent padding.
    const base = Uint8Array.from([10, 20, 30, 255, 40, 50, 60, 255, 0, 0, 0, 0])
    const mask = Uint8Array.from([5, 0, 0, 255, 7, 0, 0, 0, 5, 0, 0, 255])
    const palette = new Uint8Array(256 * 4)
    palette.set([200, 100, 50, 255], 5 * 4)
    expect([...dyePixels(base, mask, palette)]).toEqual([200, 100, 50, 255, 40, 50, 60, 255, 0, 0, 0, 0])
    // A dye the strip lacks (row of alpha 0) leaves the sheet as it is.
    expect([...dyePixels(base, mask, new Uint8Array(256 * 4))]).toEqual([...base])
  })
})

describe('fight backdrops (stage 6 Task 9)', () => {
  it('asks for a backdrop only when a scene wants it, and answers null for a map without one', () => {
    let asked = 0
    const index = createAssetIndex({ ...assets, backgrounds: { prt_fild08: () => (asked++, 4242) } })
    expect(asked).toBe(0)
    expect(index.background('prt_fild08')).toBe(4242)
    expect(asked).toBe(1)
    expect(index.background('prontera')).toBeNull()
    expect(index.background('constructor')).toBeNull()
    expect(createAssetIndex(assets).background('prt_fild08')).toBeNull()
  })

  it('gives a skill description from the client table, and nothing for an unknown or inherited name', () => {
    const withText = createAssetIndex({ ...assets, skillDescriptions: { SM_BASH: ['Type: Offensive'] } })
    expect(withText.skillDescription('SM_BASH')).toEqual(['Type: Offensive'])
    expect(withText.skillDescription('constructor')).toEqual([])
    expect(index.skillDescription('SM_BASH')).toEqual([])
  })
})

describe('sound cues (Task 8.3)', () => {
  const base: GeneratedAssets = { monsters: {}, bodies: {}, heads: {}, items: {}, ui: {}, skillIcons: {}, mapNames: {} }
  it('answers null for every cue when no sounds were bundled', () => {
    const none = createAssetIndex(base)
    expect(none.soundSource('levelUp')).toBeNull()
    expect(none.soundSource('wipe')).toBeNull()
  })
  it('gives a bundled cue its asset id and null for a cue whose file is missing', () => {
    const some = createAssetIndex({ ...base, sounds: { cues: { levelUp: () => 11, cardDrop: () => 12 } } })
    expect(some.soundSource('levelUp')).toBe(11)
    expect(some.soundSource('cardDrop')).toBe(12)
    expect(some.soundSource('jobDone')).toBeNull()
  })
})
