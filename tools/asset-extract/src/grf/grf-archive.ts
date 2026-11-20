import { closeSync, openSync, readSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import iconv from 'iconv-lite'

const HEADER_SIZE = 46
const SIGNATURE = 'Master of Magic'
const SUPPORTED_VERSION = 0x200
const FLAG_FILE = 1
/** Encryption flags (mixed / header-only DES). None of the archives this tool reads use them. */
const FLAG_ENCRYPTED = 2 | 4

export interface GrfEntry {
  /** Name as stored in the archive (backslashes, original case). */
  name: string
  compressedSize: number
  alignedSize: number
  realSize: number
  flags: number
  /** Unsigned offset of the data, relative to the end of the header. */
  offset: number
}

/** Lower-cases and uses backslashes, so names compare the way the game client compares them. */
export function normalizeName(name: string): string {
  return name.replaceAll('/', '\\').toLowerCase()
}

/** One GRF archive (version 0x200). Only the file table is kept in memory; file data is read on demand. */
export class GrfArchive {
  private readonly entries = new Map<string, GrfEntry>()

  private constructor(
    readonly path: string,
    private readonly fd: number
  ) {}

  static open(path: string): GrfArchive {
    const fd = openSync(path, 'r')
    const archive = new GrfArchive(path, fd)
    try {
      archive.readTable()
    } catch (error) {
      closeSync(fd)
      throw error
    }
    return archive
  }

  close(): void {
    closeSync(this.fd)
  }

  list(): string[] {
    return [...this.entries.values()].map((entry) => entry.name)
  }

  has(name: string): boolean {
    return this.entries.has(normalizeName(name))
  }

  entry(name: string): GrfEntry | undefined {
    return this.entries.get(normalizeName(name))
  }

  read(name: string): Buffer {
    const entry = this.entry(name)
    if (!entry) throw new Error(`${name} not found in ${this.path}`)
    if (entry.flags & FLAG_ENCRYPTED) throw new Error(`${name} in ${this.path} is encrypted (flags ${entry.flags})`)
    if (entry.realSize === 0) return Buffer.alloc(0)
    const data = inflateSync(this.readAt(HEADER_SIZE + entry.offset, entry.compressedSize))
    if (data.length !== entry.realSize) {
      throw new Error(`${name} in ${this.path}: expected ${entry.realSize} bytes, got ${data.length}`)
    }
    return data
  }

  private readAt(position: number, length: number): Buffer {
    const buffer = Buffer.allocUnsafe(length)
    let done = 0
    while (done < length) {
      const count = readSync(this.fd, buffer, done, length - done, position + done)
      if (count === 0) throw new Error(`${this.path}: unexpected end of file at ${position + done}`)
      done += count
    }
    return buffer
  }

  private readTable(): void {
    const header = this.readAt(0, HEADER_SIZE)
    if (header.toString('latin1', 0, SIGNATURE.length) !== SIGNATURE) {
      throw new Error(`${this.path} is not a GRF archive`)
    }
    const tableOffset = header.readUInt32LE(30)
    const seed = header.readUInt32LE(34)
    const fileCount = header.readUInt32LE(38) - seed - 7
    const version = header.readUInt32LE(42)
    if (version !== SUPPORTED_VERSION) {
      throw new Error(`${this.path}: GRF version 0x${version.toString(16)} is not supported`)
    }

    const sizes = this.readAt(HEADER_SIZE + tableOffset, 8)
    const table = inflateSync(this.readAt(HEADER_SIZE + tableOffset + 8, sizes.readUInt32LE(0)))
    if (table.length !== sizes.readUInt32LE(4)) throw new Error(`${this.path}: file table is damaged`)

    let position = 0
    for (let index = 0; index < fileCount; index++) {
      const nameEnd = table.indexOf(0, position)
      if (nameEnd < 0) throw new Error(`${this.path}: file table ends inside entry ${index}`)
      const name = iconv.decode(table.subarray(position, nameEnd), 'cp949')
      position = nameEnd + 1
      const entry: GrfEntry = {
        name,
        compressedSize: table.readUInt32LE(position),
        alignedSize: table.readUInt32LE(position + 4),
        realSize: table.readUInt32LE(position + 8),
        flags: table.readUInt8(position + 12),
        offset: table.readUInt32LE(position + 13)
      }
      position += 17
      if (entry.flags & FLAG_FILE) this.entries.set(normalizeName(name), entry)
    }
  }
}
