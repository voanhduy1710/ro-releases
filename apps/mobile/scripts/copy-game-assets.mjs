// Copies the art the app needs from assets-out/ into apps/mobile/assets/game/ (git-ignored) and writes
// asset-index.generated.ts there: one static `require` per file, because Metro only bundles files it can see.
// Run before `start`, `android` and `export:web`. Unchanged bytes keep timestamps; stale files are removed.
import { cpSync as copyFile, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeChanged } from '../../../tools/release/cache-files.mjs'
import { copyMinimaps, minimapsToShip } from './minimap-images.mjs'

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceDir = resolve(appDir, '../../assets-out')
const targetDir = resolve(appDir, 'assets/game')
const mapsFile = resolve(appDir, '../../packages/game-data/data/maps.json')

if (!existsSync(join(sourceDir, 'manifest.json'))) {
  throw new Error(`${sourceDir}/manifest.json is missing. Run "pnpm assets:extract all" first.`)
}
if (!existsSync(mapsFile)) throw new Error(`${mapsFile} is missing. Run "pnpm data:import" first.`)
const manifest = JSON.parse(readFileSync(join(sourceDir, 'manifest.json'), 'utf8'))

mkdirSync(targetDir, { recursive: true })
const wanted = new Set()
const cpSync = (from, to) => {
  wanted.add(to)
  if (!existsSync(to) || !readFileSync(from).equals(readFileSync(to))) copyFile(from, to)
}
const writeFileSync = (to, bytes) => { wanted.add(to); writeChanged(to, bytes) }

/** Files already copied, so a sheet shared by several monster names is copied (and listed) once. */
const copied = new Set()
function copy(relativePath) {
  if (copied.has(relativePath)) return
  const from = join(sourceDir, relativePath)
  if (!existsSync(from)) throw new Error(`manifest.json names ${relativePath} but it is not in assets-out/`)
  mkdirSync(dirname(join(targetDir, relativePath)), { recursive: true })
  cpSync(from, join(targetDir, relativePath))
  copied.add(relativePath)
}

const req = (path) => `require('./${path}')`
/** A sprite sheet entry: the PNG's Metro asset id now, the JSON only when someone asks for it (it can be large). */
const sheetEntry = (e) => `{ image: ${req(e.image)}, json: () => ${req(e.json)} as SheetJson }`

const lines = []
const section = (name, entries) => {
  lines.push(`  ${name}: {`)
  for (const [key, value] of entries) lines.push(`    ${JSON.stringify(key)}: ${value},`)
  lines.push('  },')
}

const sheets = (entries) =>
  entries.map(([key, e]) => {
    copy(e.image)
    copy(e.json)
    return [key, sheetEntry(e)]
  })

const monsters = sheets(Object.entries(manifest.monsters))
const bodies = sheets(Object.entries(manifest.players.bodies))
// Only the standard head styles 1-31 (data.grf / rdata.grf) are offered in the app; the custom styles a fallback
// archive adds would only grow the bundle (and Metro opens every asset file on web).
const STANDARD_HEADS = Object.entries(manifest.players.heads).filter(([key]) => {
  const style = Number(key.split('_')[0])
  return Number.isInteger(style) && style >= 1 && style <= 31
})
const heads = sheets(STANDARD_HEADS)
const items = Object.entries(manifest.items).map(([id, e]) => {
  copy(e.image)
  return [id, req(e.image)]
})

// UI kit art (window frames, buttons, gauges, tab bar icons) and the skill icons. Each entry keeps its pixel size,
// because the kit lays pieces out by size and a Metro asset id says nothing about it.
const uiPieces = [
  ...['lu', 'mu', 'ru', 'lm', 'bg', 'rm', 'ld', 'md', 'rd'].map((part) => `sysbox_${part}`),
  ...['left', 'mid', 'right'].flatMap((part) => ['', '2'].map((variant) => `titlebar_${part}${variant}`)),
  ...['out', 'over', 'press', 'disable'].flatMap((state) => ['left', 'mid', 'right'].map((part) => `btn_${state}_${part}`)),
  ...['l', 'm', 'r'].flatMap((part) => [`tab_${part}`, `tab_a_${part}`]),
  ...['left', 'mid', 'right'].flatMap((part) => [`gze_bg_${part}`, `gzeblue_${part}`, `gzered_${part}`]),
  ...['battle', 'party', 'status', 'equip', 'item', 'option', 'shop', 'map', 'skill'].flatMap((name) => [`menu_bt_${name}`, `menu_bt_${name}_press`]),
  'sys_close_a', 'sys_close_b', 'sys_close_c', 'no_skill', 'checkbox_0', 'checkbox_1',
  // The Equip and Status windows of the Character tab, and the arrows of the creation window.
  'equipwin_bg', 'statwin_bg', 'arw_up', 'arw_down', 'arw_left', 'arw_right',
  'equip_preview_chr_arrow_rotate_l_out', 'equip_preview_chr_arrow_rotate_r_out'
]
const uiEntry = (piece) => `{ source: ${req(piece.file)}, width: ${piece.width}, height: ${piece.height} }`
const ui = uiPieces.map((name) => {
  const piece = manifest.ui.pieces[name]
  if (!piece) throw new Error(`manifest.json has no UI piece ${name}`)
  copy(piece.file)
  return [name, uiEntry(piece)]
})

// The client has no green HP gauge or orange exp gauge picture (it paints them), so both are made from the red
// fill pieces by recolouring pixels: HP swaps red and green, exp raises green to about 35% of red.
const { PNG } = createRequire(resolve(sourceDir, '../tools/asset-extract/package.json'))('pngjs')
const recolours = {
  hp: (d, i) => [d[i + 1], d[i], d[i + 2]],
  exp: (d, i) => [d[i], Math.min(255, d[i + 1] + Math.round(d[i] * 0.35)), d[i + 2]]
}
for (const [kind, recolour] of Object.entries(recolours)) {
  for (const part of ['left', 'mid', 'right']) {
    const piece = manifest.ui.pieces[`gzered_${part}`]
    const image = PNG.sync.read(readFileSync(join(sourceDir, piece.file)))
    for (let i = 0; i < image.data.length; i += 4) {
      const [r, g, b] = recolour(image.data, i)
      image.data[i] = r
      image.data[i + 1] = g
      image.data[i + 2] = b
    }
    const file = `ui/gauge_${kind}_${part}.png`
    mkdirSync(join(targetDir, 'ui'), { recursive: true })
    writeFileSync(join(targetDir, file), PNG.sync.write(image))
    ui.push([`gauge_${kind}_${part}`, uiEntry({ ...piece, file })])
  }
}
// Dyes (stage 6 Task 8). A dyeable sheet has an `.indices.png` mask (the palette slot of every pixel). Its client
// palettes go into one strip per sheet, `dyes/<body|head>_<name>.png`: 256 pixels wide, row n is dye n (alpha 0 where
// that dye does not exist). Only the standard archives' dyes are offered (data.grf, rdata.grf: hair 1-8, clothes
// 1-4 or so); the custom archives' hundreds are left out. Dye 0 is the sheet's own colours, as in the client.
const STANDARD_ARCHIVES = new Set(['data.grf', 'rdata.grf'])
const palettes = manifest.palettes ?? { bodies: {}, heads: {}, aliases: {} }
function dyeEntry(kind, name, sheet, paletteKey) {
  const json = JSON.parse(readFileSync(join(sourceDir, sheet.json), 'utf8'))
  const target = palettes[kind === 'body' ? 'bodies' : 'heads'][paletteKey] ?? palettes[kind === 'body' ? 'bodies' : 'heads'][palettes.aliases?.[paletteKey] ?? '']
  if (json.indexed === undefined || target === undefined) return null
  const colors = Object.entries(target)
    .filter(([color, entry]) => Number(color) > 0 && STANDARD_ARCHIVES.has(entry.archive) && existsSync(join(sourceDir, entry.file)))
    .map(([color, entry]) => [Number(color), entry.file])
    .sort((a, b) => a[0] - b[0])
  if (colors.length === 0) return null
  const indices = `${dirname(sheet.json)}/${json.indexed.image}`
  copy(indices)
  const strip = new PNG({ width: 256, height: colors.at(-1)[0] + 1 })
  for (const [color, file] of colors) {
    const raw = readFileSync(join(sourceDir, file))
    for (let slot = 0; slot < 256; slot++) {
      const at = (color * 256 + slot) * 4
      strip.data[at] = raw[slot * 4]
      strip.data[at + 1] = raw[slot * 4 + 1]
      strip.data[at + 2] = raw[slot * 4 + 2]
      strip.data[at + 3] = 255
    }
  }
  const file = `dyes/${kind}_${name}.png`
  mkdirSync(join(targetDir, 'dyes'), { recursive: true })
  writeFileSync(join(targetDir, file), PNG.sync.write(strip))
  return `{ indices: ${req(indices)}, palette: ${req(file)}, colors: [${colors.map(([color]) => color).join(', ')}] }`
}
const bodyDyes = Object.entries(manifest.players.bodies).flatMap(([key, sheet]) => {
  const entry = dyeEntry('body', key, sheet, key)
  return entry === null ? [] : [[key, entry]]
})
const headDyes = STANDARD_HEADS.flatMap(([key, sheet]) => {
  const entry = dyeEntry('head', key, sheet, `head_${key}`)
  return entry === null ? [] : [[key, entry]]
})

const skillIcons = Object.entries(manifest.ui.skillIcons).map(([aegisName, e]) => {
  copy(e.file)
  return [aegisName, req(e.file)]
})

// Fight backdrops (stage 6 Task 9), one JPEG per map with spawns; absent until `pnpm assets:extract backgrounds`.
// Each is a function, so the asset is only registered when a scene asks for it (and Node-run tests, which cannot
// load a .jpg, never touch it).
const backgrounds = Object.entries(manifest.backgrounds ?? {}).map(([map, e]) => {
  copy(e.file)
  return [map, `() => ${req(e.file)}`]
})

// Background music (`pnpm assets:extract music`): Opus tracks named by the client's mp3NameTable. Absent or
// partial music is fine: a map whose track file is missing is left out, and the app then plays nothing new.
// ROIDLE_NO_MUSIC=1 leaves all music out (a smaller build). Each track is a function, like the backdrops.
const musicSection = process.env.ROIDLE_NO_MUSIC === '1' ? undefined : manifest.music
const musicTracks = Object.entries(musicSection?.tracks ?? {}).filter(([, e]) => existsSync(join(sourceDir, e.file)))
for (const [, e] of musicTracks) copy(e.file)
const bundledTracks = new Set(musicTracks.map(([track]) => track))
const musicMaps = Object.entries(musicSection?.maps ?? {}).filter(([, track]) => bundledTracks.has(track))
const musicLogin = musicSection?.login && bundledTracks.has(musicSection.login) ? musicSection.login : null

// Sound cues (`pnpm assets:extract sounds`, Task 8.3): level up, card drop, wipe and job change, Opus files
// re-encoded from the client's effect wavs. A cue whose file is missing is left out and then plays nothing.
// ROIDLE_NO_SOUNDS=1 leaves all cues out. Each cue is a function, like the music tracks.
const soundsSection = process.env.ROIDLE_NO_SOUNDS === '1' ? undefined : manifest.sounds
const soundCues = Object.entries(soundsSection?.cues ?? {}).filter(([, file]) => existsSync(join(sourceDir, file)))
for (const [, file] of soundCues) copy(file)

// The map-name table comes from `pnpm assets:extract tables`; until it has been run the app shows internal names.
const tablePath = join(sourceDir, 'tables/map-names.json')
mkdirSync(join(targetDir, 'tables'), { recursive: true })
if (existsSync(tablePath)) cpSync(tablePath, join(targetDir, 'tables/map-names.json'))
else writeFileSync(join(targetDir, 'tables/map-names.json'), '{}\n')
// Skill descriptions (stage 5 Task 13) come from the same command; the skill detail shows none until then.
const descriptionsPath = join(sourceDir, 'tables/skill-descriptions.json')
if (existsSync(descriptionsPath)) cpSync(descriptionsPath, join(targetDir, 'tables/skill-descriptions.json'))
else writeFileSync(join(targetDir, 'tables/skill-descriptions.json'), '{}\n')

lines.push('// Written by scripts/copy-game-assets.mjs. Do not edit; git-ignored.')
lines.push("import type { SheetJson } from '@ro-idle/game-data'")
lines.push("import type { GeneratedAssets } from '../../src/data/asset-lookup.ts'")
lines.push('')
lines.push('export const generatedAssets: GeneratedAssets = {')
section('monsters', monsters)
section('bodies', bodies)
section('heads', heads)
section('bodyDyes', bodyDyes)
section('headDyes', headDyes)
section('items', items)
section('ui', ui)
section('skillIcons', skillIcons)
section('backgrounds', backgrounds)
// Minimaps are shrunk on the way in, and only the game's own maps get one. minimaps.json (not imported by the app)
// remembers what each small copy was made from, so the next build leaves it alone.
const minimaps = minimapsToShip(manifest.minimaps, JSON.parse(readFileSync(mapsFile, 'utf8')).map((map) => map.name), sourceDir)
const minimapRecord = join(targetDir, 'minimaps.json')
const minimapsMade = copyMinimaps(minimaps.map(([, file]) => file), sourceDir, targetDir, minimapRecord)
for (const file of [minimapRecord, ...minimaps.map(([, file]) => join(targetDir, file))]) wanted.add(file)
section('minimaps', minimaps.map(([map, file]) => [map, `() => ${req(file)}`]))
lines.push('  music: {')
lines.push(`    login: ${JSON.stringify(musicLogin)},`)
lines.push(`    maps: ${JSON.stringify(Object.fromEntries(musicMaps))},`)
lines.push('    tracks: {')
for (const [track, e] of musicTracks) lines.push(`      ${JSON.stringify(track)}: () => ${req(e.file)},`)
lines.push('    }')
lines.push('  },')
lines.push('  sounds: {')
lines.push('    cues: {')
for (const [cue, file] of soundCues) lines.push(`      ${JSON.stringify(cue)}: () => ${req(file)},`)
lines.push('    }')
lines.push('  },')
lines.push(`  mapNames: ${req('tables/map-names.json')},`)
lines.push(`  skillDescriptions: ${req('tables/skill-descriptions.json')}`)
lines.push('}')
writeFileSync(join(targetDir, 'asset-index.generated.ts'), lines.join('\n') + '\n')
function prune(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name)
    if (entry.isDirectory()) { prune(file); if (readdirSync(file).length === 0) rmSync(file, { recursive: true }) }
    else if (!wanted.has(file)) rmSync(file)
  }
}
prune(targetDir)

function sizeOf(dir) {
  let total = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    total += entry.isDirectory() ? sizeOf(path) : statSync(path).size
  }
  return total
}
const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1)
console.log(
  `Copied ${copied.size} files to ${targetDir}: ${monsters.length} monster names, ${bodies.length} bodies, ` +
    `${heads.length} heads (${bodyDyes.length} bodies and ${headDyes.length} heads with dyes), ${items.length} item icons, ${ui.length} UI pieces, ${skillIcons.length} skill icons, ${backgrounds.length} backgrounds, ${minimaps.length} minimaps (${minimapsMade} made now), ${musicTracks.length} music tracks (${mb(musicTracks.reduce((sum, [, e]) => sum + statSync(join(targetDir, e.file)).size, 0))} MB) for ${musicMaps.length} maps, ${soundCues.length} sound cues, ${mb(sizeOf(targetDir))} MB`
)
