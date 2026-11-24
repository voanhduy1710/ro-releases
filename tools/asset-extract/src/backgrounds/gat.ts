/**
 * A map's walk grid (.gat): one cell per game cell, rows from y = 0 (south), 20 bytes each from byte 14 with the
 * type at byte 16 (rAthena map.cpp:3855-3887, map_readgat). Types 1 (wall) and 5 (gap) cannot be walked; 0, 2, 3
 * (water), 4 and 6 can (map.cpp:3285-3292, map_gat2cell).
 */
export interface Gat {
  width: number
  height: number
  walkable: Uint8Array
}

const WALKABLE_TYPES = new Set([0, 2, 3, 4, 6])

export function parseGat(file: Buffer): Gat {
  if (file.toString('latin1', 0, 4) !== 'GRAT') throw new Error('not a GAT file')
  const width = file.readUInt32LE(6)
  const height = file.readUInt32LE(10)
  if (file.length < 14 + width * height * 20) throw new Error('GAT cells are cut short')
  const walkable = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) walkable[i] = WALKABLE_TYPES.has(file.readUInt32LE(14 + i * 20 + 16)) ? 1 : 0
  return { width, height, walkable }
}

/** A window of ground cells; `y` is its southern row. Smaller than asked on a ground smaller than that. */
export interface CellWindow {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The `width` × `height` window of ground cells (one ground cell is 2 × 2 game cells) holding the most walkable
 * game cells, so a fight backdrop shows floor rather than the void around a dungeon. Ties go to the window nearest
 * the map's middle, then the lowest y, then the lowest x, so the pick never changes between runs.
 */
export function busiestWindow(gat: Gat, groundWidth: number, groundHeight: number, width: number, height: number): CellWindow {
  const w = Math.min(width, groundWidth)
  const h = Math.min(height, groundHeight)
  // Walkable game cells per ground cell, then a summed-area table over the ground grid.
  const sums = new Int32Array((groundWidth + 1) * (groundHeight + 1))
  for (let y = 0; y < groundHeight; y++) {
    for (let x = 0; x < groundWidth; x++) {
      let count = 0
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const gx = x * 2 + dx
          const gy = y * 2 + dy
          if (gx < gat.width && gy < gat.height) count += gat.walkable[gy * gat.width + gx]!
        }
      }
      const at = (y + 1) * (groundWidth + 1) + x + 1
      sums[at] = count + sums[at - 1]! + sums[at - groundWidth - 1]! - sums[at - groundWidth - 2]!
    }
  }
  const sum = (x: number, y: number) =>
    sums[(y + h) * (groundWidth + 1) + x + w]! - sums[y * (groundWidth + 1) + x + w]! - sums[(y + h) * (groundWidth + 1) + x]! + sums[y * (groundWidth + 1) + x]!
  const midX = groundWidth - w
  const midY = groundHeight - h
  let best = { x: Math.floor(midX / 2), y: Math.floor(midY / 2) }
  let bestCount = -1
  let bestDistance = Number.POSITIVE_INFINITY
  for (let y = 0; y <= groundHeight - h; y++) {
    for (let x = 0; x <= groundWidth - w; x++) {
      const count = sum(x, y)
      // Twice the offset from the middle, in whole numbers.
      const distance = Math.abs(2 * x - midX) + Math.abs(2 * y - midY)
      if (count > bestCount || (count === bestCount && distance < bestDistance)) {
        best = { x, y }
        bestCount = count
        bestDistance = distance
      }
    }
  }
  return { ...best, width: w, height: h }
}
