// Minimaps for the app. The client's pictures are 512 px and weigh 175 MB together, but a minimap is drawn at most
// 58 points wide (232 px on a 4x phone). copy-game-assets.mjs ships them at 256 px with at most 256 colours.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'

const { PNG } = createRequire(new URL('../../../tools/asset-extract/package.json', import.meta.url))('pngjs')

export const MINIMAP_SIZE = 256
const COLOURS = 256

/** [map, file] of every map of the game whose picture was extracted. Other pictures can never be shown. */
export function minimapsToShip(minimaps, mapNames, sourceDir) {
  const known = new Set(mapNames)
  return Object.entries(minimaps ?? {})
    .filter(([map, { file }]) => known.has(map) && existsSync(path.join(sourceDir, file)))
    .map(([map, { file }]) => [map, file])
}

/**
 * Writes the small copy of each file. `recordFile` remembers which original and which version of this script made
 * each copy, so an unchanged one is left alone. Returns how many were made.
 */
export function copyMinimaps(files, sourceDir, targetDir, recordFile) {
  const script = hash(readFileSync(fileURLToPath(import.meta.url)))
  const old = readRecord(recordFile)
  const record = {}
  let made = 0
  for (const file of files) {
    const source = readFileSync(path.join(sourceDir, file))
    const target = path.join(targetDir, file)
    const from = `${script} ${hash(source)}`
    if (old[file]?.from !== from || !existsSync(target) || hash(readFileSync(target)) !== old[file].to) {
      mkdirSync(path.dirname(target), { recursive: true })
      writeFileSync(target, shrinkMinimap(source))
      made++
    }
    record[file] = { from, to: hash(readFileSync(target)) }
  }
  mkdirSync(path.dirname(recordFile), { recursive: true })
  if (made > 0 || Object.keys(old).length !== files.length) writeFileSync(recordFile, JSON.stringify(record))
  return made
}

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

function readRecord(file) {
  if (!existsSync(file)) return {}
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return {} } // cut short: make the copies again
}

/** A PNG no larger than 256 px on its longer side, with a palette. A picture that would not get smaller is kept. */
export function shrinkMinimap(bytes) {
  const small = scaleDown(PNG.sync.read(bytes))
  const out = palettePng(small, reduceColours(small.data))
  const scaled = out.length < bytes.length || Math.max(small.width, small.height) === MINIMAP_SIZE
  return scaled ? out : bytes
}

/** Averages the source area under each new pixel. Colours count by their alpha, so see-through black adds no edge. */
function scaleDown({ width, height, data }) {
  const scale = MINIMAP_SIZE / Math.max(width, height)
  if (scale >= 1) return { width, height, data }
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const columns = spans(width, w)
  const rows = spans(height, h)
  const out = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, alpha = 0, area = 0
    for (const [sy, rowShare] of rows[y]) for (const [sx, columnShare] of columns[x]) {
      const at = (sy * width + sx) * 4
      const share = rowShare * columnShare
      const weight = share * data[at + 3]
      r += data[at] * weight
      g += data[at + 1] * weight
      b += data[at + 2] * weight
      alpha += weight
      area += share
    }
    if (alpha === 0) continue
    const at = (y * w + x) * 4
    out[at] = Math.round(r / alpha)
    out[at + 1] = Math.round(g / alpha)
    out[at + 2] = Math.round(b / alpha)
    out[at + 3] = Math.round(alpha / area)
  }
  return { width: w, height: h, data: out }
}

/** For each new pixel, the old pixels under it and how much of each is covered. */
function spans(from, to) {
  const step = from / to
  return Array.from({ length: to }, (_, i) => {
    const start = i * step
    const end = Math.min(from, start + step)
    const covered = []
    for (let at = Math.floor(start); at < end; at++) {
      const share = Math.min(end, at + 1) - Math.max(start, at)
      if (share > 1e-6) covered.push([at, share])
    }
    return covered
  })
}

/** Median cut: split the group of colours with the largest spread until there are 256 groups; each takes its average. */
function reduceColours(data) {
  const counts = new Map()
  for (let at = 0; at < data.length; at += 4) {
    const key = data.readUInt32BE(at)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const colours = [...counts].map(([key, count]) => ({ key, count, c: [key >>> 24, (key >>> 16) & 255, (key >>> 8) & 255, key & 255] }))
  const groups = [group(colours)]
  while (groups.length < COLOURS) {
    let widest = 0
    for (let i = 1; i < groups.length; i++) if (groups[i].spread > groups[widest].spread) widest = i
    const { members, channel, mean, spread } = groups[widest]
    if (spread === 0) break
    const low = members.filter((one) => one.c[channel] <= mean[channel])
    const high = members.filter((one) => one.c[channel] > mean[channel])
    groups.splice(widest, 1, group(low), group(high))
  }
  const palette = []
  const slotOf = new Map()
  for (const { members, mean } of groups) {
    for (const one of members) slotOf.set(one.key, palette.length)
    palette.push(mean.map(Math.round))
  }
  return { palette, slotOf }
}

/** A group's average colour, and the channel along which its pixels differ most (`spread` = summed squared error). */
function group(members) {
  let total = 0
  const sum = [0, 0, 0, 0]
  const squares = [0, 0, 0, 0]
  for (const { c, count } of members) {
    total += count
    for (let i = 0; i < 4; i++) { sum[i] += c[i] * count; squares[i] += c[i] * c[i] * count }
  }
  const mean = sum.map((value) => value / total)
  // One colour has no spread; the sums above could still leave a rounding error.
  if (members.length === 1) return { members, mean, channel: 0, spread: 0 }
  const errors = squares.map((value, i) => value - mean[i] * sum[i])
  const spread = Math.max(...errors)
  return { members, mean, channel: errors.indexOf(spread), spread }
}

/** pngjs cannot write palette PNGs, so the file is put together here: header, palette, its alphas, pixels, end. */
function palettePng({ width, height, data }, { palette, slotOf }) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bits per pixel
  header[9] = 3 // palette
  const rows = Buffer.alloc((width + 1) * height) // each row starts with filter byte 0
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    rows[y * (width + 1) + 1 + x] = slotOf.get(data.readUInt32BE((y * width + x) * 4))
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('PLTE', Buffer.from(palette.flatMap((colour) => colour.slice(0, 3)))),
    chunk('tRNS', Buffer.from(palette.map((colour) => colour[3]))),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

function chunk(type, body) {
  const out = Buffer.alloc(body.length + 12)
  out.writeUInt32BE(body.length, 0)
  out.write(type, 4, 'latin1')
  body.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, body.length + 8)), body.length + 8)
  return out
}
