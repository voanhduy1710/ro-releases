import type { Warp } from '@ro-idle/game-data'
import { parsePosition, uniqueName, type NpcEntry } from './npc-script.ts'
import type { Reference } from './reference.ts'
import type { Report } from './report.ts'

/** The script file that holds the Kafra teleport tables and the destinations' cells. */
export const KAFRA_FUNCTIONS_FILE = 'npc/kafras/functions_kafras.txt'

type Destination = { map: string; x: number; y: number }
type Table = { destinations: string[]; prices: number[] }

/** Text of one `function script <name> { ... }` block: from its header to the next function header. */
function functionText(text: string, name: string): string | null {
  const start = text.search(new RegExp('function\\s+script\\s+' + name + '\\s*\\{'))
  if (start === -1) return null
  const next = text.slice(start + 1).search(/\nfunction\s+script\s/)
  return next === -1 ? text.slice(start) : text.slice(start, start + 1 + next)
}

/**
 * `F_KafSet`: for each town (`.@map$ == "prontera"`) the list of destination names and the list of prices.
 * Prices are the base prices; the VIP doubling at the end of the function applies to non-VIP accounts of some
 * servers only and is not part of the tables. A branch that lacks one of the two lists is reported, not guessed.
 */
function readTables(text: string, report: Report): Map<string, Table> {
  const body = functionText(text, 'F_KafSet') ?? ''
  const tables = new Map<string, Table>()
  const heads = [...body.matchAll(/\.@map\$\s*==\s*"([^"]+)"/g)]
  heads.forEach((head, index) => {
    const section = body.slice(head.index, heads[index + 1]?.index ?? body.length)
    const names = /setarray\s+@wrpD\$\[0\]\s*,([^;]*);/.exec(section)?.[1]
    const prices = /setarray\s+@wrpP\[0\]\s*,([^;]*);/.exec(section)?.[1]
    const town = head[1] ?? ''
    if (names === undefined || prices === undefined) {
      report.warn('kafra-table-unreadable', KAFRA_FUNCTIONS_FILE, town, 'a town branch of F_KafSet without both the destination and the price list')
      return
    }
    const destinations = [...names.matchAll(/"([^"]*)"/g)].map((m) => m[1] ?? '')
    const list = [...prices.matchAll(/\d+/g)].map((m) => Number(m[0]))
    if (destinations.length !== list.length) {
      report.warn('kafra-table-unreadable', KAFRA_FUNCTIONS_FILE, town, `${destinations.length} destinations but ${list.length} prices`)
      return
    }
    tables.set(town, { destinations, prices: list })
  })
  return tables
}

/**
 * `F_KafTele`: the cell each destination name warps to. A destination with two warps (Izlude: Renewal first,
 * then the Pre-Renewal cell after `else`) takes the last one, which is the Pre-Renewal branch.
 */
function readDestinations(text: string, report: Report): Map<string, Destination> {
  const body = functionText(text, 'F_KafTele') ?? ''
  const destinations = new Map<string, Destination>()
  const heads = [...body.matchAll(/@wrpD\$\[\.@j\]\s*==\s*"([^"]+)"/g)]
  heads.forEach((head, index) => {
    const section = body.slice(head.index, heads[index + 1]?.index ?? body.length)
    const warps = [...section.matchAll(/\bwarp\s+"([A-Za-z0-9_]+)"\s*,\s*(\d+)\s*,\s*(\d+)/g)]
    const last = warps[warps.length - 1]
    if (last === undefined) {
      report.warn('kafra-destination-unreadable', KAFRA_FUNCTIONS_FILE, head[1] ?? '', 'no warp command after the destination name')
      return
    }
    destinations.set(head[1] ?? '', { map: last[1] ?? '', x: Number(last[2]), y: Number(last[3]) })
  })
  return destinations
}

/**
 * Maps where a loaded NPC script calls `F_KafSet` (the teleport tables are chosen by the NPC's own map), with the
 * position of the first such NPC. Duplicates of a script count at their own map.
 */
function kafraMaps(entries: NpcEntry[]): Map<string, { x: number; y: number }> {
  const sources = new Map<string, NpcEntry>()
  for (const entry of entries) if (entry.type === 'script') sources.set(uniqueName(entry.name), entry)
  const maps = new Map<string, { x: number; y: number }>()
  for (const entry of entries) {
    const source = entry.type === 'duplicate' ? sources.get(entry.option) : entry.type === 'script' ? entry : undefined
    if (source === undefined || !/callfunc\s+"F_KafSet"/.test(source.body)) continue
    const at = parsePosition(entry)
    if (at !== null && !maps.has(at.map)) maps.set(at.map, { x: at.x, y: at.y })
  }
  return maps
}

/**
 * Kafra teleports as warps with `via: 'kafra'` and their price, one per pair of maps. Only towns whose Kafra
 * script is loaded by the Pre-Renewal chain get edges (a town with a table but no loaded Kafra is reported).
 */
export function importKafraWarps(ref: Reference, entries: NpcEntry[], report: Report): Warp[] {
  if (!ref.exists(KAFRA_FUNCTIONS_FILE)) {
    report.warn('kafra-file-missing', KAFRA_FUNCTIONS_FILE, null, 'no Kafra teleport edges were imported')
    return []
  }
  const text = ref.readText(KAFRA_FUNCTIONS_FILE).replace(/\r/g, '')
  const tables = readTables(text, report)
  const targets = readDestinations(text, report)
  const loaded = kafraMaps(entries)

  for (const town of tables.keys()) {
    if (!loaded.has(town)) report.warn('kafra-town-not-loaded', KAFRA_FUNCTIONS_FILE, town, 'a teleport table for a town whose Kafra the Pre-Renewal chain does not load: no edges')
  }
  for (const map of loaded.keys()) {
    if (!tables.has(map)) report.warn('kafra-map-without-table', KAFRA_FUNCTIONS_FILE, map, 'a loaded Kafra calls F_KafSet on a map that has no teleport table: no edges')
  }

  const warps: Warp[] = []
  for (const [town, at] of loaded) {
    const table = tables.get(town)
    if (table === undefined) continue
    table.destinations.forEach((name, index) => {
      const target = targets.get(name)
      if (target === undefined) {
        report.warn('kafra-destination-unknown', KAFRA_FUNCTIONS_FILE, name, `from ${town}: no warp cell for this destination name`)
        return
      }
      if (target.map === town) return
      warps.push({ fromMap: town, fromX: at.x, fromY: at.y, toMap: target.map, toX: target.x, toY: target.y, via: 'kafra', price: table.prices[index] ?? 0 })
    })
  }
  return warps
}
