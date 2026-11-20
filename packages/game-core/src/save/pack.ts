import { gunzipSync, gzipSync } from 'fflate'
import { decodeBase64, encodeBase64 } from './base64.ts'

/**
 * Text ⇄ save text: gzip, then base64.
 *
 * The text packed is JSON with every character outside ASCII written as a `\uXXXX` escape, so one character is
 * one byte and no UTF-8 encoder or decoder is needed (the phone's engine may have neither). `JSON.parse` turns
 * the escapes back into the original characters.
 */

export type UnpackResult = { text: string } | { error: 'notBase64' | 'notGzip'; detail: string }

/** Bytes in the gzip frame around the data: 10 of header, 8 of trailer (checksum and size). */
const HEADER = 10
const TRAILER = 8
/** Deflate cannot shrink data by more than about 1,032 times; a save claiming more is damaged. */
const MAX_RATIO = 1_032
/** White space and the invisible characters chat apps add (`\s` covers the no-break space and U+FEFF). */
const PADDING = /[\s​-‍⁠]+/g

const CHUNK = 8_192

export function packText(text: string): string {
  const ascii = text.replace(/[\u0080-￿]/g, (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'))
  const bytes = new Uint8Array(ascii.length)
  for (let at = 0; at < ascii.length; at++) bytes[at] = ascii.charCodeAt(at)
  // `mtime: 0` leaves the timestamp out of the gzip header, so the same text always packs to the same save.
  return encodeBase64(gzipSync(bytes, { mtime: 0 }))
}

/** Reverses `packText`. Never throws: anything that is not a whole, undamaged save comes back as an error. */
export function unpackText(save: string): UnpackResult {
  const cleaned = save.replace(PADDING, '')
  if (cleaned.length === 0) return { error: 'notBase64', detail: 'the text is empty' }
  const zipped = decodeBase64(cleaned)
  if (typeof zipped === 'string') return { error: 'notBase64', detail: zipped }

  const problem = gzipProblem(zipped)
  if (problem !== null) return { error: 'notGzip', detail: problem }
  let bytes: Uint8Array
  try {
    bytes = gunzipSync(zipped)
  } catch (thrown) {
    return { error: 'notGzip', detail: `the packed data is cut short or damaged (${messageOf(thrown)})` }
  }
  // fflate does not check the trailer, so a save damaged in transit is caught here.
  if (bytes.length !== uint32(zipped, zipped.length - 4) || crc32(bytes) !== uint32(zipped, zipped.length - 8)) {
    return { error: 'notGzip', detail: 'the checksum does not match: the text is cut short or damaged' }
  }

  let text = ''
  for (let at = 0; at < bytes.length; at += CHUNK) {
    text += String.fromCharCode.apply(null, bytes.subarray(at, at + CHUNK) as unknown as number[])
  }
  return { text }
}

/** What is wrong with the gzip frame, judged before any memory is set aside for its contents. */
function gzipProblem(zipped: Uint8Array): string | null {
  if (zipped.length < HEADER + TRAILER) return 'the data is too short to be a save'
  if (zipped[0] !== 0x1f || zipped[1] !== 0x8b || zipped[2] !== 8) return 'the data does not start like gzip'
  if (uint32(zipped, zipped.length - 4) > zipped.length * MAX_RATIO) return 'the size written in the data is impossible: it is damaged'
  return null
}

/** The little-endian unsigned 32-bit number at `at`. */
function uint32(bytes: Uint8Array, at: number): number {
  return (((bytes[at] as number) | ((bytes[at + 1] as number) << 8) | ((bytes[at + 2] as number) << 16) | ((bytes[at + 3] as number) << 24)) >>> 0)
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
  return value >>> 0
})

/** The CRC-32 checksum gzip keeps of the unpacked data. */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let at = 0; at < bytes.length; at++) crc = (crc >>> 8) ^ (CRC_TABLE[(crc ^ (bytes[at] as number)) & 0xff] as number)
  return (crc ^ 0xffffffff) >>> 0
}

function messageOf(thrown: unknown): string {
  return thrown instanceof Error ? thrown.message : String(thrown)
}
