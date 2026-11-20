// Copies the art the app needs from assets-out/ into apps/mobile/assets/game/ (git-ignored) and writes
// asset-index.generated.ts there: one static `require` per file, because Metro only bundles files it can see.
// Run before `start`, `android` and `export:web`. Safe to run again: the target folder is rebuilt from scratch.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourceDir = resolve(appDir, '../../assets-out')
const targetDir = resolve(appDir, 'assets/game')

if (!existsSync(join(sourceDir, 'manifest.json'))) {
  throw new Error(`${sourceDir}/manifest.json is missing. Run "pnpm assets:extract all" first.`)
}
const manifest = JSON.parse(readFileSync(join(sourceDir, 'manifest.json'), 'utf8'))

rmSync(targetDir, { recursive: true, force: true })
mkdirSync(targetDir, { recursive: true })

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
const heads = sheets(Object.entries(manifest.players.heads))
const items = Object.entries(manifest.items).map(([id, e]) => {
  copy(e.image)
  return [id, req(e.image)]
})

// The map-name table comes from `pnpm assets:extract tables`; until it has been run the app shows internal names.
const tablePath = join(sourceDir, 'tables/map-names.json')
mkdirSync(join(targetDir, 'tables'), { recursive: true })
if (existsSync(tablePath)) cpSync(tablePath, join(targetDir, 'tables/map-names.json'))
else writeFileSync(join(targetDir, 'tables/map-names.json'), '{}\n')

lines.push('// Written by scripts/copy-game-assets.mjs. Do not edit; git-ignored.')
lines.push("import type { SheetJson } from '@ro-idle/game-data'")
lines.push("import type { GeneratedAssets } from '../../src/data/asset-lookup.ts'")
lines.push('')
lines.push('export const generatedAssets: GeneratedAssets = {')
section('monsters', monsters)
section('bodies', bodies)
section('heads', heads)
section('items', items)
lines.push(`  mapNames: ${req('tables/map-names.json')}`)
lines.push('}')
writeFileSync(join(targetDir, 'asset-index.generated.ts'), lines.join('\n') + '\n')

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
    `${heads.length} heads, ${items.length} item icons, ${mb(sizeOf(targetDir))} MB`
)
