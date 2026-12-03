import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import type { GrfSet } from './grf/grf-set.ts'
import { coverage, type SectionResult } from './manifest.ts'
import { decodeBmp } from './sprite/bmp.ts'

/** Korean user-interface folder; GRF names are decoded by the existing archive reader. */
export const MINIMAP_FOLDER = 'data\\texture\\유저인터페이스\\map\\'

export function extractMinimaps(grf: Pick<GrfSet, 'list' | 'read'>, outDir: string): SectionResult {
  const started = performance.now()
  const maps: Record<string, { file: string; width: number; height: number }> = {}
  const gaps: { name: string; reason: string }[] = []
  const names = grf.list().filter((name) => name.toLowerCase().startsWith(MINIMAP_FOLDER) && /^[a-z0-9_-]+\.bmp$/i.test(name.slice(MINIMAP_FOLDER.length)))
  mkdirSync(join(outDir, 'minimaps'), { recursive: true })
  for (const name of names) {
    const map = name.slice(MINIMAP_FOLDER.length, -4).toLowerCase()
    try {
      const bitmap = decodeBmp(grf.read(name))
      const png = new PNG({ width: bitmap.width, height: bitmap.height })
      bitmap.rgba.copy(png.data)
      const file = `minimaps/${map}.png`
      writeFileSync(join(outDir, file), PNG.sync.write(png))
      maps[map] = { file, width: bitmap.width, height: bitmap.height }
    } catch (error) {
      gaps.push({ name: map, reason: String(error) })
    }
  }
  const found = Object.keys(maps).length
  return { manifest: maps, report: {
    wantedFrom: MINIMAP_FOLDER + '*.bmp', wanted: names.length, found, coverage: coverage(found, names.length),
    seconds: (performance.now() - started) / 1000, gaps,
    warnings: names.length ? [] : ['Client has no minimaps; the app draws a map box.'], versions: {}
  } }
}
