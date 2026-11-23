// Writes build/icon.ico: a placeholder app icon (a gold diamond on dark blue, no game art), PNG images at 256, 48,
// 32 and 16 pixels in one .ico, as electron-builder wants for Windows (at least 256 x 256).
// Run once: node scripts/make-icon.mjs   (the .ico is committed; replace it with real art any time).
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { deflateSync } from 'node:zlib'

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

/** One RGBA PNG of `size` pixels. */
function png(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1))
  const c = (size - 1) / 2
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const at = y * (size * 4 + 1) + 1 + x * 4
      // Rounded square background.
      const r = size * 0.18
      const dx = Math.max(0, Math.abs(x - c) - (c - r))
      const dy = Math.max(0, Math.abs(y - c) - (c - r))
      const inside = Math.hypot(dx, dy) <= r
      // A diamond in the middle, with a lighter upper half.
      const diamond = Math.abs(x - c) + Math.abs(y - c) <= size * 0.32
      let rgba = [0, 0, 0, 0]
      if (inside) rgba = [29, 42, 68, 255]
      if (diamond) rgba = y < c ? [247, 205, 96, 255] : [214, 160, 52, 255]
      raw.set(rgba, at)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const sizes = [256, 48, 32, 16]
const images = sizes.map(png)
const head = Buffer.alloc(6 + 16 * sizes.length)
head.writeUInt16LE(0, 0)
head.writeUInt16LE(1, 2) // icon
head.writeUInt16LE(sizes.length, 4)
let offset = head.length
sizes.forEach((size, i) => {
  const e = 6 + 16 * i
  head[e] = size === 256 ? 0 : size
  head[e + 1] = size === 256 ? 0 : size
  head.writeUInt16LE(1, e + 4) // planes
  head.writeUInt16LE(32, e + 6) // bits per pixel
  head.writeUInt32LE(images[i].length, e + 8)
  head.writeUInt32LE(offset, e + 12)
  offset += images[i].length
})
const out = path.resolve(import.meta.dirname, '../build/icon.ico')
mkdirSync(path.dirname(out), { recursive: true })
writeFileSync(out, Buffer.concat([head, ...images]))
console.log(`wrote ${out}`)
