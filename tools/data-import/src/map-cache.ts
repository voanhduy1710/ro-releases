import { inflateSync } from 'node:zlib'
import { ImportError, type Reference } from './reference.ts'

export type CachedMap = {
  width: number
  height: number
  /** Cells a character can stand on. */
  walkableCells: number
}

/**
 * Map cache files in the order the server searches them: the first file that has a map wins. `db/import/` is the
 * server owner's folder; without it the template shipped with rAthena (an empty cache) is used.
 */
const CACHE_FILES = ['db/import/map_cache.dat', 'db/import-tmpl/map_cache.dat', 'db/pre-re/map_cache.dat', 'db/map_cache.dat']

/** File size (uint32), map count (uint16), and two bytes of padding the documentation does not mention. */
const MAIN_HEADER = 8
const NAME_LENGTH = 12
/** Name, width (int16), height (int16), compressed length (int32). */
const MAP_HEADER = NAME_LENGTH + 2 + 2 + 4

/**
 * Cell types that can be walked on (see map_gat2cell in src/map/map.cpp): 0 ground, 3 water, and the unnamed types
 * 2, 4 and 6. Type 1 is a wall and 5 a gap that can be shot across but not walked.
 */
const WALKABLE = new Set([0, 2, 3, 4, 6])

type Entry = { file: string; width: number; height: number; compressed: Buffer }

export type MapCache = {
  names(): string[]
  /** Size and walkable area of a map; null when no cache file has it. */
  get(name: string): CachedMap | null
}

/** Opens the reference's map cache files (format: doc/map_cache.txt). Cell data is only unpacked when asked for. */
export function openMapCache(ref: Reference): MapCache {
  const entries = new Map<string, Entry>()
  for (const file of CACHE_FILES) {
    if (!ref.exists(file)) continue
    for (const [name, entry] of readIndex(ref, file)) {
      if (!entries.has(name)) entries.set(name, entry)
    }
  }
  return {
    names: () => [...entries.keys()],
    get: (name) => {
      const entry = entries.get(name)
      return entry === undefined ? null : measure(name, entry)
    }
  }
}

function readIndex(ref: Reference, file: string): Map<string, Entry> {
  const data = ref.readBytes(file)
  if (data.length < MAIN_HEADER) throw new ImportError(file, null, 'map cache is shorter than its header')
  const mapCount = data.readUInt16LE(4)
  const entries = new Map<string, Entry>()
  let offset = MAIN_HEADER
  for (let i = 0; i < mapCount; i++) {
    if (offset + MAP_HEADER > data.length) throw new ImportError(file, null, `map cache ends inside the header of map ${i + 1}`)
    const rawName = data.subarray(offset, offset + NAME_LENGTH)
    const end = rawName.indexOf(0)
    const name = rawName.subarray(0, end === -1 ? NAME_LENGTH : end).toString('latin1')
    const width = data.readInt16LE(offset + NAME_LENGTH)
    const height = data.readInt16LE(offset + NAME_LENGTH + 2)
    const length = data.readInt32LE(offset + NAME_LENGTH + 4)
    const start = offset + MAP_HEADER
    if (length < 0 || start + length > data.length) throw new ImportError(file, null, `map cache ends inside the cells of ${name}`)
    entries.set(name, { file, width, height, compressed: data.subarray(start, start + length) })
    offset = start + length
  }
  return entries
}

function measure(name: string, entry: Entry): CachedMap {
  let cells: Buffer
  try {
    cells = inflateSync(entry.compressed)
  } catch {
    throw new ImportError(entry.file, null, `cell data of map ${name} cannot be unpacked`)
  }
  if (cells.length !== entry.width * entry.height) {
    throw new ImportError(entry.file, null, `map ${name} has ${cells.length} cells, expected ${entry.width * entry.height}`)
  }
  let walkableCells = 0
  for (const cell of cells) if (WALKABLE.has(cell)) walkableCells++
  return { width: entry.width, height: entry.height, walkableCells }
}
