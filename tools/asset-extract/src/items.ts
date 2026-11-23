import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { PNG } from 'pngjs'
import { coverage, type Gap, type SectionResult } from './manifest.ts'
import { decodeBmp } from './sprite/bmp.ts'
import { wantedItems } from './wanted.ts'
import type { ExtractContext } from './write-sprite.ts'

interface ItemEntry {
  aegisName: string
  resolvedBy: string
  image: string
  archive: string
}

/**
 * Writes `items/<id>.png` (the 24×24 inventory icon) for every wanted item. An item named on the command line
 * without an id is written under its name.
 */
export function extractItems(context: ExtractContext, names: readonly string[] | undefined): SectionResult {
  const started = Date.now()
  const wanted = wantedItems(names)
  const entries: Record<string, ItemEntry> = {}
  const gaps: Gap[] = []
  /** Encoded PNG per client icon file: many items share an icon. */
  const pngByIcon = new Map<string, Buffer>()
  mkdirSync(join(context.outDir, 'items'), { recursive: true })

  for (const item of wanted.entries) {
    const key = String(item.id ?? item.aegisName)
    const gap = (reason: string): void => {
      gaps.push({ name: item.aegisName, ...(item.id === undefined ? {} : { id: item.id }), reason })
    }
    if (!/^[\w-]+$/.test(key)) {
      gap('name is not usable as a file name')
      continue
    }
    const resolved = context.names.itemIcon(item)
    if ('reason' in resolved) {
      gap(resolved.reason)
      continue
    }
    try {
      let png = pngByIcon.get(resolved.path)
      if (!png) {
        const icon = decodeBmp(context.grf.read(resolved.path))
        const image = new PNG({ width: icon.width, height: icon.height })
        icon.rgba.copy(image.data)
        png = PNG.sync.write(image)
        pngByIcon.set(resolved.path, png)
      }
      writeFileSync(join(context.outDir, 'items', `${key}.png`), png)
      entries[key] = { aegisName: item.aegisName, resolvedBy: resolved.via, image: `items/${key}.png`, archive: basename(context.grf.source(resolved.path)!.path) }
    } catch (error) {
      gap(`icon could not be decoded: ${(error as Error).message}`)
    }
  }

  const found = Object.keys(entries).length
  return {
    manifest: entries,
    report: {
      wantedFrom: wanted.source,
      wanted: wanted.entries.length,
      found,
      coverage: coverage(found, wanted.entries.length),
      seconds: (Date.now() - started) / 1000,
      gaps,
      warnings: [...context.names.problems],
      versions: {}
    }
  }
}
