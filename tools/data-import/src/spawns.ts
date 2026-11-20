import type { Spawn } from '@ro-idle/game-data'
import type { NameIndex } from './names.ts'
import { parsePosition, type NpcEntry } from './npc-script.ts'
import type { Report } from './report.ts'

/**
 * Permanent monster spawns:
 * `<map>,<x>,<y>[,<spanX>,<spanY>] TAB monster TAB <name>[,<level>] TAB <mob>,<amount>[,<delay1>[,<delay2>[,<event>...]]]`
 * `boss_monster` is the same with the boss flag. A spawn of a monster the monster database does not have is
 * reported and skipped.
 */
export function importSpawns(entries: NpcEntry[], report: Report, mobs: NameIndex): Spawn[] {
  const spawns: Spawn[] = []
  for (const entry of entries) {
    if (entry.type !== 'monster' && entry.type !== 'boss_monster') continue
    const at = parsePosition(entry)
    const parts = entry.parameters.split(',').map((p) => p.trim())
    const count = Number(parts[1])
    if (at === null || !Number.isInteger(count) || count <= 0) {
      report.warn('spawn-unreadable', entry.file, entry.name, `line ${entry.line}: ${entry.position} ${entry.parameters}`)
      continue
    }
    const mobId = mobs.id(parts[0] ?? '')
    if (mobId === null) {
      report.warn('spawn-unknown-monster', entry.file, parts[0] ?? '', `line ${entry.line}: ${count} on ${at.map}`)
      continue
    }
    const level = Number(entry.name.split(',')[1])
    spawns.push({
      map: at.map,
      mobId,
      count,
      x: at.x,
      y: at.y,
      spanX: at.rest[0] ?? 0,
      spanY: at.rest[1] ?? 0,
      respawnMs: Number(parts[2] ?? 0) || 0,
      respawnVarianceMs: Number(parts[3] ?? 0) || 0,
      boss: entry.type === 'boss_monster',
      level: Number.isInteger(level) && level > 0 ? level : null
    })
  }
  return spawns
}
