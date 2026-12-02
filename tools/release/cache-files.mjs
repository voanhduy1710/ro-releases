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
export function syncTree(from, to, { rootNames } = {}) {
  if (existsSync(to) && lstatSync(to).isSymbolicLink()) throw new Error('Build input destination cannot be a junction')
  mkdirSync(to, { recursive: true })
  const entries = readdirSync(from, { withFileTypes: true }).filter(entry => !rootNames || rootNames.includes(entry.name))
  const names = new Set(entries.map((entry) => entry.name))
  for (const name of readdirSync(to)) if (!names.has(name)) rmSync(path.join(to, name), { recursive: true, force: true })
  for (const entry of entries) {
    const source = path.join(from, entry.name), target = path.join(to, entry.name)
    if (entry.isDirectory()) syncTree(source, target)
    else {
      if (existsSync(target) && lstatSync(target).isSymbolicLink()) throw new Error('Build input destination cannot be a symlink')
      if (!existsSync(target) || !readFileSync(source).equals(readFileSync(target))) cpSync(source, target, { dereference: true })
    }
  }
}
