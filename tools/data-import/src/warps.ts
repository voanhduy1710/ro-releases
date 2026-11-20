import type { Warp } from '@ro-idle/game-data'
import { mapName, parsePosition, uniqueName, type NpcEntry } from './npc-script.ts'
import type { Report } from './report.ts'

/** `warp "map",x,y` inside NPC code. */
const WARP_COMMAND = /\bwarp\s*\(?\s*"([A-Za-z0-9_@#-]+)"\s*,\s*(\d+)\s*,\s*(\d+)/g

/** Special warp targets that are not maps: a random cell of the same map, and the player's save point. */
const NOT_MAPS = new Set(['random', 'savepoint', 'save'])

/**
 * Connections between maps: warp points (and their duplicates), plus NPCs standing on a map whose code warps the
 * player to another map. Warp points that start disabled or hidden are left out; quests switch those on.
 */
export function importWarps(entries: NpcEntry[], report: Report): Warp[] {
  const warps: Warp[] = []
  const targets = new Map<string, { toMap: string; toX: number; toY: number }>()

  for (const entry of entries) {
    if (entry.type !== 'warp' && entry.type !== 'warp2') continue
    const from = parsePosition(entry)
    const parts = entry.parameters.split(',').map((p) => p.trim())
    const [toX, toY] = [Number(parts[3]), Number(parts[4])]
    if (from === null || parts.length < 5 || !Number.isFinite(toX) || !Number.isFinite(toY)) {
      report.warn('warp-unreadable', entry.file, entry.name, `line ${entry.line}: ${entry.parameters}`)
      continue
    }
    const target = { toMap: mapName(parts[2] ?? ''), toX, toY }
    targets.set(uniqueName(entry.name), target)
    if (entry.option === '') warps.push({ fromMap: from.map, fromX: from.x, fromY: from.y, ...target, via: 'portal' })
  }

  for (const entry of entries) {
    if (entry.type !== 'duplicate') continue
    const target = targets.get(entry.option)
    const from = parsePosition(entry)
    if (target !== undefined && from !== null) {
      warps.push({ fromMap: from.map, fromX: from.x, fromY: from.y, ...target, via: 'portal' })
    }
  }

  const seen = new Set<string>()
  for (const entry of entries) {
    if (entry.type !== 'script' || entry.body === '') continue
    const from = parsePosition(entry)
    if (from === null) continue
    for (const match of entry.body.matchAll(WARP_COMMAND)) {
      const toMap = mapName(match[1] ?? '')
      const key = `${from.map}>${toMap}`
      // One edge per pair of maps is enough for travel; the first destination cell found is kept.
      if (toMap === from.map || NOT_MAPS.has(toMap.toLowerCase()) || seen.has(key)) continue
      seen.add(key)
      warps.push({ fromMap: from.map, fromX: from.x, fromY: from.y, toMap, toX: Number(match[2]), toY: Number(match[3]), via: 'npc' })
    }
  }
  return warps
}
