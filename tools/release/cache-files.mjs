import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/** Compare bytes, not just timestamps: edited data with the same size must invalidate Metro/Gradle inputs. */
export function writeChanged(file, bytes) {
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  if (existsSync(file) && readFileSync(file).equals(data)) return false
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, data)
  return true
}

/** Exact mirror of generated inputs; remove vanished files while preserving unchanged file timestamps. */
export function syncTree(from, to, { rootNames, include, prefix = '' } = {}) {
  if (existsSync(to) && lstatSync(to).isSymbolicLink()) throw new Error('Build input destination cannot be a junction')
  mkdirSync(to, { recursive: true })
  const relative = (name) => prefix ? `${prefix}/${name}` : name
  const entries = readdirSync(from, { withFileTypes: true }).filter(entry =>
    (!rootNames || rootNames.includes(entry.name)) && (!include || include(relative(entry.name), entry.isDirectory())))
  const names = new Set(entries.map((entry) => entry.name))
  for (const name of readdirSync(to)) if (!names.has(name)) rmSync(path.join(to, name), { recursive: true, force: true })
  for (const entry of entries) {
    const source = path.join(from, entry.name), target = path.join(to, entry.name)
    if (entry.isDirectory()) syncTree(source, target, { include, prefix: relative(entry.name) })
    else {
      if (existsSync(target) && lstatSync(target).isSymbolicLink()) throw new Error('Build input destination cannot be a symlink')
      if (!existsSync(target) || !readFileSync(source).equals(readFileSync(target))) cpSync(source, target, { dereference: true })
    }
  }
}

/** The app offers only palettes from the standard archives; custom palettes are not read or shipped. */
export function gameArtMirrorOptions(manifest) {
  const keyFor = (file) => process.platform === 'win32' ? file.toLowerCase() : file
  const palettes = new Set()
  const ancestors = new Set()
  for (const kind of ['bodies', 'heads']) for (const entries of Object.values(manifest.palettes?.[kind] ?? {})) {
    for (const entry of Object.values(entries)) {
      if (!['data.grf', 'rdata.grf'].includes(entry.archive)) continue
      const file = keyFor(entry.file.replaceAll('\\', '/'))
      palettes.add(file)
      const parts = file.split('/')
      for (let i = 1; i < parts.length; i++) ancestors.add(parts.slice(0, i).join('/'))
    }
  }
  return {
    // Every folder copy-game-assets reads. A missing one is skipped silently by the copier (music, minimaps and sounds are optional).
    rootNames: ['manifest.json', 'monsters', 'items', 'players', 'ui', 'palettes', 'backgrounds', 'tables', 'music', 'minimaps', 'sounds'],
    include: (file, directory) => file !== 'palettes' && !file.startsWith('palettes/') || (directory ? ancestors.has(keyFor(file)) : palettes.has(keyFor(file)))
  }
}
