import { coverage, type Gap, type SectionResult } from './manifest.ts'
import { basename } from 'node:path'
import { wantedMonsters } from './wanted.ts'
import { tally, writeSprite, type ExtractContext, type WrittenSprite } from './write-sprite.ts'

interface MonsterEntry {
  id?: number
  /** Sprite name inside the client, without folder or extension. */
  sprite: string
  resolvedBy: string
  json: string
  image: string
  archives: { spr: string; act: string }
}

/**
 * Writes `monsters/<aegisName>.png` and `.json` for every wanted monster. Monsters that share a client sprite
 * share one pair of files: the manifest entry of each points at the files of the first.
 */
export function extractMonsters(context: ExtractContext, names: readonly string[] | undefined): SectionResult {
  const started = Date.now()
  const wanted = wantedMonsters(names)
  const entries: Record<string, MonsterEntry> = {}
  const gaps: Gap[] = []
  const warnings = [...context.names.problems]
  const versions: Record<string, number> = {}
  const writtenBySprite = new Map<string, WrittenSprite>()

  for (const monster of wanted.entries) {
    const gap = (reason: string): void => {
      gaps.push({ name: monster.aegisName, ...(monster.id === undefined ? {} : { id: monster.id }), reason })
    }
    if (!/^[\w-]+$/.test(monster.aegisName)) {
      gap('name is not usable as a file name')
      continue
    }
    const resolved = context.names.monster(monster)
    if ('reason' in resolved) {
      gap(resolved.reason)
      continue
    }
    try {
      let written = writtenBySprite.get(resolved.path)
      if (!written) {
        written = writeSprite(context, resolved.path, 'monster', 'monsters', monster.aegisName)
        writtenBySprite.set(resolved.path, written)
        tally(versions, written.versions)
        warnings.push(...written.warnings)
      }
      entries[monster.aegisName] = {
        ...(monster.id === undefined ? {} : { id: monster.id }),
        sprite: resolved.path.slice(resolved.path.lastIndexOf('\\') + 1),
        resolvedBy: resolved.via,
        json: written.json,
        image: written.image,
        archives: { spr: basename(context.grf.source(`${resolved.path}.spr`)!.path), act: basename(context.grf.source(`${resolved.path}.act`)!.path) }
      }
    } catch (error) {
      gap(`sprite could not be decoded: ${(error as Error).message}`)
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
      warnings,
      versions
    }
  }
}
